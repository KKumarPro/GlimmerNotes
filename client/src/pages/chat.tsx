import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useParams } from "wouter";
import { motion } from "framer-motion";
import { ArrowLeft, MessageCircle, Send, Timer, Users, WifiOff } from "lucide-react";
import type { ChatMessage, Conversation } from "@shared/schema";
import { Layout } from "@/components/Layout";
import { ErrorState } from "@/components/PageStates";
import { PersonAvatar, personName } from "@/components/PersonAvatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/use-auth";
import { addChatMessage, useSocket } from "@/hooks/use-socket";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { cn } from "@/lib/utils";

const PENDING = "pending-";
const HOUR_MS = 60 * 60_000;
const LIFETIME_MS = 24 * HOUR_MS;

const expiresIn = (message: ChatMessage, now: number) =>
  message.createdAt ? new Date(message.createdAt).getTime() + LIFETIME_MS - now : LIFETIME_MS;

/** "5h left", or "20 min left" */
const leftText = (ms: number) => (ms >= HOUR_MS ? `${Math.floor(ms / HOUR_MS)}h left` : `${Math.max(1, Math.ceil(ms / 60_000))} min left`);

function ConversationList({ selectedId, onSelect }: { selectedId?: string; onSelect: (id: string) => void }) {
  const { data: conversations, isLoading, error } = useQuery<Conversation[]>({
    queryKey: ["/api/friends/conversations"],
  });

  if (isLoading) {
    return (
      <div className="space-y-2" role="status" aria-label="Loading">
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 rounded-xl" />)}
      </div>
    );
  }
  if (error) return <ErrorState error={error} />;
  if (!conversations?.length) {
    return (
      <div className="text-center py-8">
        <Users className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
        <p className="text-muted-foreground text-sm">No friends to chat with yet</p>
        <p className="text-muted-foreground text-xs mt-2">Add friends to start chatting!</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {conversations.map(({ friendshipId, friend, online, lastMessage }, index) => (
        <button
          key={friendshipId}
          type="button"
          className={cn(
            "w-full flex items-center gap-3 p-3 rounded-xl text-left border transition-colors",
            friend.id === selectedId
              ? "bg-primary/20 border-primary/30"
              : "bg-muted/30 border-transparent hover:bg-muted/50",
          )}
          onClick={() => onSelect(friend.id)}
          data-testid={`chat-item-${index}`}
        >
          <PersonAvatar person={friend} online={online} className="w-9 h-9 text-sm" />
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-medium text-foreground truncate" data-testid={`chat-name-${index}`}>
              {personName(friend)}
            </span>
            <span className="block text-xs text-muted-foreground truncate">
              {lastMessage?.content ?? "Say hello!"}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}

function ChatWindow({ conversation, onBack }: { conversation: Conversation; onBack: () => void }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { friend, online } = conversation;
  const [draft, setDraft] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const queryKey = ["/api/chat", friend.id];

  const { data: loaded, isLoading, error } = useQuery<ChatMessage[]>({ queryKey });
  // Messages also disappear from a page that stays open.
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const messages = loaded?.filter((message) => expiresIn(message, now) > 0);
  const latestId = messages?.at(-1)?.id;

  const sendMutation = useMutation({
    mutationFn: async ({ content }: { content: string; pendingId: string }): Promise<ChatMessage> =>
      (await apiRequest("POST", `/api/chat/${friend.id}`, { content })).json(),
    // Show the message right away, and swap in the saved one when it arrives.
    onMutate: async ({ content, pendingId }) => {
      await queryClient.cancelQueries({ queryKey });
      addChatMessage(friend.id, {
        id: pendingId, senderId: user!.id, receiverId: friend.id, content,
        type: "text", roomId: null, createdAt: new Date(),
      });
    },
    onSuccess: (message, { pendingId }) => addChatMessage(friend.id, message, pendingId),
    onError: (sendError, { content, pendingId }) => {
      queryClient.setQueryData<ChatMessage[]>(queryKey, (all) => all?.filter((m) => m.id !== pendingId));
      setDraft((current) => current || content);
      toast({ title: "Message not sent", description: sendError.message, variant: "destructive" });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["/api/friends/conversations"] }),
  });

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [latestId]);

  const send = (event: React.FormEvent) => {
    event.preventDefault();
    const content = draft.trim();
    if (!content || !messages) return;
    sendMutation.mutate({ content, pendingId: `${PENDING}${Date.now()}` });
    setDraft("");
  };

  return (
    <>
      <CardHeader className="border-b border-border/50 p-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" className="lg:hidden p-2" onClick={onBack} aria-label="Back to conversations">
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <PersonAvatar person={friend} online={online} />
          <div>
            <p className="font-medium text-foreground" data-testid="text-chat-partner">{personName(friend)}</p>
            <p className="text-sm text-muted-foreground" data-testid="text-presence">{online ? "Online" : "Offline"}</p>
          </div>
          <p className="ml-auto text-xs text-muted-foreground flex items-center gap-1" title="Messages disappear 24 hours after they were sent">
            <Timer className="w-3.5 h-3.5" /> 24h
          </p>
        </div>
      </CardHeader>

      <div ref={listRef} className="flex-1 min-h-0 p-4 overflow-y-auto space-y-4" data-testid="messages-container">
        {isLoading && (
          <div className="space-y-4" role="status" aria-label="Loading">
            <Skeleton className="h-12 w-48 rounded-2xl" />
            <Skeleton className="h-12 w-56 rounded-2xl ml-auto" />
          </div>
        )}
        {error && <ErrorState error={error} />}
        {messages?.length === 0 && (
          <div className="text-center py-8">
            <MessageCircle className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
            <p className="text-muted-foreground">Start a conversation!</p>
            <p className="text-xs text-muted-foreground mt-2">Messages disappear after 24 hours</p>
          </div>
        )}
        {messages?.map((message, index) => {
          const isOwn = message.senderId === user?.id;
          const isPending = message.id.startsWith(PENDING);
          return (
            <div
              key={message.id}
              className={cn("flex", isOwn ? "justify-end" : "justify-start")}
              data-testid={`message-${index}`}
            >
              <div
                className={cn(
                  "max-w-[80%] sm:max-w-xs p-3 rounded-2xl transition-opacity",
                  isOwn
                    ? "bg-gradient-to-r from-primary to-accent text-white rounded-tr-sm"
                    : "bg-muted text-foreground rounded-tl-sm",
                  isPending && "opacity-60",
                )}
              >
                <p className="text-sm whitespace-pre-wrap break-words">{message.content}</p>
                <p className="text-xs opacity-70 mt-1">
                  {isPending ? "Sending..." : message.createdAt && new Date(message.createdAt).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                  {!isPending && ` · ${leftText(expiresIn(message, now))}`}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      <form onSubmit={send} className="p-4 border-t border-border/50 flex gap-3">
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={2000}
          aria-label="Message"
          placeholder="Type a cosmic message..."
          className="flex-1 bg-input border-border text-foreground"
          data-testid="input-message"
        />
        <Button
          type="submit"
          disabled={!draft.trim()}
          aria-label="Send"
          className="bg-gradient-to-r from-primary to-accent hover:from-primary/90 hover:to-accent/90 glow-button"
          data-testid="button-send"
        >
          <Send className="w-4 h-4" />
        </Button>
      </form>
    </>
  );
}

export default function Chat() {
  const { friendId } = useParams<{ friendId?: string }>();
  const [, navigate] = useLocation();
  const { isConnected } = useSocket();
  const { data: conversations } = useQuery<Conversation[]>({ queryKey: ["/api/friends/conversations"] });
  const selected = conversations?.find((c) => c.friend.id === friendId);

  return (
    <Layout hideAssistant>
      <div className="py-8 sm:py-12 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <motion.div
          className="text-center mb-8 sm:mb-12"
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
        >
          <h1 className="text-4xl font-bold text-foreground mb-4">Cosmic Chat</h1>
          <p className="text-lg text-muted-foreground">Connect across the universe</p>
        </motion.div>

        {!isConnected && (
          <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground mb-4" role="status">
            <WifiOff className="w-4 h-4" /> Connecting for live messages...
          </p>
        )}

        {/* Small screens show either the list or the open conversation. */}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          <Card className={cn("glassmorphism h-[32rem] flex-col", selected ? "hidden lg:flex" : "flex")} data-testid="card-chat-list">
            <CardHeader>
              <CardTitle className="text-lg text-foreground flex items-center">
                <MessageCircle className="w-5 h-5 mr-2" />
                Conversations
              </CardTitle>
            </CardHeader>
            <CardContent className="flex-1 min-h-0 overflow-y-auto p-4 pt-0">
              <ConversationList selectedId={friendId} onSelect={(id) => navigate(`/chat/${id}`)} />
            </CardContent>
          </Card>

          <Card
            className={cn("glassmorphism h-[32rem] flex-col lg:col-span-3 lg:flex", selected ? "flex" : "hidden")}
            data-testid="card-chat-window"
          >
            {selected ? (
              <ChatWindow key={selected.friend.id} conversation={selected} onBack={() => navigate("/chat")} />
            ) : (
              <CardContent className="flex-1 flex flex-col items-center justify-center text-center">
                <MessageCircle className="w-16 h-16 text-muted-foreground mb-4" />
                <p className="text-foreground text-lg font-medium mb-2">Select a conversation</p>
                <p className="text-muted-foreground">Choose a friend to start chatting</p>
              </CardContent>
            )}
          </Card>
        </div>
      </div>
    </Layout>
  );
}
