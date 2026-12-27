import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, MessageCircle, Send, Timer } from "lucide-react";
import type { ChatMessage, UserSummary } from "@shared/schema";
import { ErrorState } from "@/components/PageStates";
import { PersonAvatar, personName } from "@/components/PersonAvatar";
import { Button } from "@/components/ui/button";
import { CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/use-auth";
import { useReadWhileShown } from "@/hooks/use-notifications";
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

interface ChatWindowProps {
  friend: UserSummary;
  online: boolean;
  onBack?: () => void;
  /** Smaller, for next to a game, with quick reactions. */
  compact?: boolean;
}

const REACTIONS = ["😂", "❤️", "🔥", "👏", "😮", "🥺"];

export function ChatWindow({ friend, online, onBack, compact }: ChatWindowProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { typing, sayTyping } = useSocket();
  const isTyping = typing.has(friend.id);
  useReadWhileShown(`/chat/${friend.id}`);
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
        type: "text", roomId: null, readAt: null, createdAt: new Date(),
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
  }, [latestId, isTyping]);
  const lastOwn = messages?.findLast((message) => message.senderId === user?.id);

  const sendText = (content: string) => {
    if (content && messages) sendMutation.mutate({ content, pendingId: `${PENDING}${Date.now()}` });
  };
  const send = (event: React.FormEvent) => {
    event.preventDefault();
    sendText(draft.trim());
    if (messages) setDraft("");
  };

  return (
    <>
      <CardHeader className={cn("border-b border-border/50", compact ? "p-3" : "p-4")}>
        <div className="flex items-center gap-3">
          {onBack && <Button variant="ghost" size="sm" className="lg:hidden p-2" onClick={onBack} aria-label="Back to conversations">
            <ArrowLeft className="w-4 h-4" />
          </Button>}
          <PersonAvatar person={friend} online={online} className={compact ? "w-8 h-8 text-sm" : undefined} />
          <div>
            <p className="font-medium text-foreground" data-testid="text-chat-partner">{personName(friend)}</p>
            <p className="text-sm text-muted-foreground" data-testid="text-presence" aria-live="polite">{isTyping ? "typing..." : online ? "Online" : "Offline"}</p>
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
                  {message.id === lastOwn?.id && message.readAt && " · Seen"}
                </p>
              </div>
            </div>
          );
        })}
        {isTyping && (
          <div className="flex justify-start" data-testid="typing">
            <span className="bg-muted rounded-2xl rounded-tl-sm px-4 py-3 flex gap-1" aria-hidden>
              {[0, 1, 2].map((i) => <span key={i} className="w-1.5 h-1.5 rounded-full bg-foreground/70 animate-bounce" style={{ animationDelay: `${i * 0.15}s` }} />)}
            </span>
          </div>
        )}
      </div>

      {compact && (
        <div className="flex justify-between px-3 pt-2 border-t border-border/50" data-testid="quick-reactions">
          {REACTIONS.map((emoji) => (
            <button key={emoji} type="button" onClick={() => sendText(emoji)} aria-label={`Send ${emoji}`} className="text-xl p-1 rounded-lg hover:bg-muted/50 active:scale-125 transition-transform">
              {emoji}
            </button>
          ))}
        </div>
      )}
      <form onSubmit={send} className={cn("flex gap-3", compact ? "p-3" : "p-4 border-t border-border/50")}>
        <Input
          value={draft}
          onChange={(e) => { setDraft(e.target.value); if (e.target.value) sayTyping(friend.id); }}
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
