import { useQuery } from "@tanstack/react-query";
import { useLocation, useParams } from "wouter";
import { motion } from "framer-motion";
import { MessageCircle, Users, WifiOff } from "lucide-react";
import type { Conversation } from "@shared/schema";
import { ChatWindow } from "@/components/ChatWindow";
import { Layout } from "@/components/Layout";
import { ErrorState } from "@/components/PageStates";
import { PersonAvatar, personName } from "@/components/PersonAvatar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useNotifications } from "@/hooks/use-notifications";
import { useSocket } from "@/hooks/use-socket";
import { cn } from "@/lib/utils";

function ConversationList({ selectedId, onSelect }: { selectedId?: string; onSelect: (id: string) => void }) {
  const { data: conversations, isLoading, error } = useQuery<Conversation[]>({
    queryKey: ["/api/friends/conversations"],
  });
  const { typing } = useSocket();
  const { unread } = useNotifications();
  const unreadFrom = (friendId: string) => unread.find(({ link }) => link === `/chat/${friendId}`)?.count ?? 0;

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
              {typing.has(friend.id) ? "typing..." : lastMessage?.content ?? "Say hello!"}
            </span>
          </span>
          {unreadFrom(friend.id) > 0 && friend.id !== selectedId && (
            <span className="min-w-5 h-5 px-1 rounded-full bg-accent text-white text-xs font-bold flex items-center justify-center" data-testid={`chat-unread-${index}`}>
              {unreadFrom(friend.id)}
            </span>
          )}
        </button>
      ))}
    </div>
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
              <ChatWindow key={selected.friend.id} friend={selected.friend} online={selected.online} onBack={() => navigate("/chat")} />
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
