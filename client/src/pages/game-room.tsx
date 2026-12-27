import type { ComponentProps } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useParams } from "wouter";
import type { GameView } from "@shared/games";
import type { Conversation } from "@shared/schema";
import { ChatWindow } from "@/components/ChatWindow";
import { ConfirmButton } from "@/components/ConfirmButton";
import { OpponentStatus, useBubbles } from "@/components/games/Companion";
import { GameTable } from "@/components/GameTable";
import { Layout } from "@/components/Layout";
import { ContentSkeleton, ErrorState } from "@/components/PageStates";
import { personName } from "@/components/PersonAvatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";

function statusText(game: GameView, opponentName: string): string {
  if (game.status === "abandoned") {
    return game.result === "won" ? `${opponentName} left, so you win!` : "You left this game";
  }
  if (game.result) return { won: "You won! 🎉", lost: `${opponentName} won`, draw: "It's a draw! 🤝", together: "You did it together! 💜" }[game.result];
  return game.myTurn ? "Your turn" : `${opponentName}'s turn`;
}

/** The game itself, together with everything that shows the other player is really there. */
function Table({ game, friend, ...props }: Omit<ComponentProps<typeof GameTable>, "live" | "side" | "bubbles"> & { friend?: Conversation }) {
  const bubbles = useBubbles(game.opponent.id, props.me.id);
  return (
    <GameTable
      {...props}
      game={game}
      bubbles={bubbles}
      live={<OpponentStatus game={game} />}
      // Only friends can write to each other, and a friendship may have ended during a game.
      side={friend && (
        <Card className="glassmorphism flex flex-col h-[26rem] lg:h-[36rem] lg:sticky lg:top-6" data-testid="card-game-chat">
          <ChatWindow key={friend.friend.id} compact friend={friend.friend} online={friend.online} />
        </Card>
      )}
    />
  );
}

export default function GameRoom() {
  const { gameId } = useParams<{ gameId: string }>();
  const [, navigate] = useLocation();
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const queryKey = ["/api/games", gameId];
  const { data: game, isLoading, error } = useQuery<GameView>({ queryKey });

  const post = (path: string) => async (body: unknown): Promise<GameView> =>
    (await apiRequest("POST", `/api/games/${path}`, body)).json();
  const showError = (mutationError: Error) => {
    toast({ title: "That didn't work", description: mutationError.message, variant: "destructive" });
    queryClient.invalidateQueries({ queryKey });
  };
  const show = (updated: GameView) => {
    queryClient.setQueryData(["/api/games", updated.id], updated);
    queryClient.invalidateQueries({ queryKey: ["/api/games"], exact: true });
    queryClient.invalidateQueries({ queryKey: ["/api/friends"] });
    if (updated.result) queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
  };

  const moveMutation = useMutation({ mutationFn: post(`${gameId}/move`), onSuccess: show, onError: showError });
  const leaveMutation = useMutation({ mutationFn: post(`${gameId}/leave`), onSuccess: show, onError: showError });
  const rematchMutation = useMutation({
    mutationFn: post(""),
    onSuccess: (created) => { show(created); navigate(`/games/${created.id}`); },
    onError: showError,
  });

  const { data: conversations } = useQuery<Conversation[]>({ queryKey: ["/api/friends/conversations"] });

  if (isLoading) return <Layout><ContentSkeleton /></Layout>;
  if (error || !game || !user) return <Layout><ErrorState error={error} /></Layout>;

  const opponentName = personName(game.opponent);

  return (
    <Table
      game={game}
      friend={conversations?.find(({ friend }) => friend.id === game.opponent.id)}
      me={user}
      names={{ me: "You", them: opponentName }}
      status={statusText(game, opponentName)}
      canPlay={game.myTurn && !moveMutation.isPending}
      onMove={(move) => moveMutation.mutate({ move })}
      footer={game.status === "active" ? (
        <ConfirmButton
          title="Leave this game?"
          description={`${opponentName} will win.`}
          action="Leave game"
          onConfirm={() => leaveMutation.mutate({})}
        >
          <Button variant="ghost" size="sm" className="text-muted-foreground" data-testid="button-leave-game">
            Leave game
          </Button>
        </ConfirmButton>
      ) : (
        <Button
          className="bg-gradient-to-r from-primary to-accent glow-button"
          disabled={rematchMutation.isPending}
          onClick={() => rematchMutation.mutate({ gameType: game.gameType, opponentId: game.opponent.id })}
          data-testid="button-rematch"
        >
          Play again
        </Button>
      )}
    />
  );
}
