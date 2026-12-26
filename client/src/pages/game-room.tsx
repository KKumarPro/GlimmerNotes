import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { Link, useLocation, useParams } from "wouter";
import { GAME_LABELS, type GameView } from "@shared/games";
import { ConfirmButton } from "@/components/ConfirmButton";
import { GameBoard } from "@/components/GameBoards";
import { Layout } from "@/components/Layout";
import { ContentSkeleton, ErrorState } from "@/components/PageStates";
import { personName } from "@/components/PersonAvatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";

function statusText(game: GameView, opponentName: string): string {
  if (game.status === "abandoned") {
    return game.result === "won" ? `${opponentName} left, so you win!` : "You left this game";
  }
  if (game.result) return { won: "You won! 🎉", lost: `${opponentName} won`, draw: "It's a draw! 🤝" }[game.result];
  return game.myTurn ? "Your turn" : `Waiting for ${opponentName}`;
}

export default function GameRoom() {
  const { gameId } = useParams<{ gameId: string }>();
  const [, navigate] = useLocation();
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
  if (error || !game) return <Layout><ErrorState error={error} /></Layout>;

  const opponentName = personName(game.opponent);

  return (
    <Layout>
      <div className="max-w-xl mx-auto px-4 py-12">
        <Button asChild variant="ghost" size="sm" className="mb-4">
          <Link href="/games"><ArrowLeft className="w-4 h-4 mr-2" />All games</Link>
        </Button>
        <Card className="glassmorphism" data-testid="card-game">
          <CardHeader className="text-center">
            <CardTitle className="text-2xl text-foreground">{GAME_LABELS[game.gameType]}</CardTitle>
            <p className="text-muted-foreground">You and {opponentName}</p>
            <div aria-live="polite">
              <Badge variant={game.myTurn || game.result === "won" ? "default" : "secondary"} data-testid="game-status">
                {statusText(game, opponentName)}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-6">
            <GameBoard
              game={game}
              opponentName={opponentName}
              canPlay={game.myTurn && !moveMutation.isPending}
              onMove={(move) => moveMutation.mutate({ move })}
            />
            <div className="text-center">
              {game.status === "active" ? (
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
            </div>
          </CardContent>
        </Card>
      </div>
    </Layout>
  );
}
