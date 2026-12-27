import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useParams } from "wouter";
import type { GameView } from "@shared/games";
import { ConfirmButton } from "@/components/ConfirmButton";
import { GameTable } from "@/components/GameTable";
import { Layout } from "@/components/Layout";
import { ContentSkeleton, ErrorState } from "@/components/PageStates";
import { personName } from "@/components/PersonAvatar";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";

function statusText(game: GameView, opponentName: string): string {
  if (game.status === "abandoned") {
    return game.result === "won" ? `${opponentName} left, so you win!` : "You left this game";
  }
  if (game.result) return { won: "You won! 🎉", lost: `${opponentName} won`, draw: "It's a draw! 🤝", together: "You did it together! 💜" }[game.result];
  return game.myTurn ? "Your turn" : `Waiting for ${opponentName}`;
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

  if (isLoading) return <Layout><ContentSkeleton /></Layout>;
  if (error || !game || !user) return <Layout><ErrorState error={error} /></Layout>;

  const opponentName = personName(game.opponent);

  return (
    <GameTable
      game={game}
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
