import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Hand } from "lucide-react";
import type { GameView } from "@shared/games";
import type { ChatMessage, Conversation } from "@shared/schema";
import { personName } from "@/components/PersonAvatar";
import { Button } from "@/components/ui/button";
import { useSocket } from "@/hooks/use-socket";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { cn } from "@/lib/utils";

const BUBBLE_MS = 6000;

/** What was just said, as speech bubbles above the two players. */
export function useBubbles(friendId: string, myId: string) {
  const { data: messages } = useQuery<ChatMessage[]>({ queryKey: ["/api/chat", friendId] });
  const [bubbles, setBubbles] = useState<{ mine: string | null; theirs: string | null }>({ mine: null, theirs: null });
  const latest = messages?.at(-1);
  const id = latest?.id;
  useEffect(() => {
    if (!latest?.createdAt) return;
    const left = new Date(latest.createdAt).getTime() + BUBBLE_MS - Date.now();
    if (left <= 0) return;
    const side = latest.senderId === myId ? "mine" : "theirs";
    setBubbles((all) => ({ ...all, [side]: latest.content }));
    const timer = setTimeout(() => setBubbles((all) => ({ ...all, [side]: null })), Math.min(left, BUBBLE_MS));
    return () => clearTimeout(timer);
    // Only a new message counts, not a changed one, such as when it was seen.
  }, [id]);
  return bubbles;
}

export function SpeechBubble({ text, right }: { text: string | null; right?: boolean }) {
  if (!text) return null;
  const onlyEmoji = /^[\p{Extended_Pictographic}\uFE0F\u200D]{1,8}$/u.test(text);
  return (
    <span
      className={cn("game-piece-bubble absolute top-3 max-w-[42%] rounded-2xl bg-white text-slate-900 shadow-xl px-3 py-2 text-sm font-medium break-words line-clamp-3",
        right ? "right-[8%] rounded-br-sm" : "left-[8%] rounded-bl-sm", onlyEmoji && "text-3xl px-4")}
      data-testid={right ? "bubble-theirs" : "bubble-mine"}
    >
      {text}
    </span>
  );
}

/** Says what the other player is doing, so that nobody has to wait and wonder. */
export function OpponentStatus({ game }: { game: GameView }) {
  const { typing, presence, isConnected } = useSocket();
  const { toast } = useToast();
  const { data: conversations } = useQuery<Conversation[]>({ queryKey: ["/api/friends/conversations"] });
  const { opponent, theirTurn, myTurn } = game;
  const name = personName(opponent);
  const here = presence[game.id] ?? false;
  const online = conversations?.find(({ friend }) => friend.id === opponent.id)?.online ?? false;
  const nudgeMutation = useMutation({
    mutationFn: () => apiRequest("POST", `/api/games/${game.id}/nudge`),
    onSuccess: () => toast({ title: `${name} has been reminded 👋` }),
    onError: (error: Error) => toast({ title: "Not yet", description: error.message }),
  });
  if (!isConnected) return <p className="text-sm text-muted-foreground" role="status">Connecting...</p>;

  const doing =
    typing.has(opponent.id) ? "is typing..."
    : game.status !== "active" ? (here ? "is still here" : "has left the table")
    : here ? (theirTurn ? "is here and thinking..." : myTurn ? "is here and watching you" : "is here")
    : online ? "is somewhere else in Glimmer"
    : theirTurn ? "isn't here right now. We've told them it's their turn"
    : "isn't here right now. The game waits for them";
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-sm text-muted-foreground" data-testid="opponent-status">
      <span className="flex items-center gap-2" role="status">
        <span className={cn("w-2.5 h-2.5 rounded-full shrink-0", here ? "bg-green-500 animate-pulse" : online ? "bg-amber-400" : "bg-muted-foreground/40")} aria-hidden />
        {name} {doing}
      </span>
      {theirTurn && !myTurn && (
        <Button size="sm" variant="outline" className="h-7 glassmorphism" disabled={nudgeMutation.isPending} onClick={() => nudgeMutation.mutate()} data-testid="button-nudge">
          <Hand className="w-3.5 h-3.5 mr-1.5" />Nudge
        </Button>
      )}
    </div>
  );
}
