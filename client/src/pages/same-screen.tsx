import { useState } from "react";
import { Link, useParams } from "wouter";
import { GAMES, GAME_TYPES, type GameType } from "@shared/games";
import { applyMove, canPlay, firstTurn, initialState, InvalidMove, viewGame, type PlayableGame } from "@shared/rules";
import type { UserSummary } from "@shared/schema";
import { GameTable } from "@/components/GameTable";
import { personName } from "@/components/PersonAvatar";
import { Button } from "@/components/ui/button";
import { PageSkeleton } from "@/components/PageStates";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import NotFound from "@/pages/not-found";

/** Someone who tries Glimmer without an account. */
const VISITOR: UserSummary = { id: "visitor", username: "Player 1", displayName: null, avatar: "preset:0" };
const GUEST: UserSummary = { id: "guest", username: "Player 2", displayName: null, avatar: "preset:1" };

const newGame = (gameType: GameType, hostId: string): PlayableGame => ({
  id: "same-screen", gameType, player1Id: hostId, player2Id: GUEST.id, status: "active", winnerId: null,
  currentTurn: firstTurn(gameType, hostId), gameState: initialState(gameType, hostId, GUEST.id),
});

/** Two people on one device. The game runs in the browser, and nothing is saved. */
function SameScreenGame({ gameType, host }: { gameType: GameType; host: UserSummary }) {
  const { toast } = useToast();
  const [game, setGame] = useState(() => newGame(gameType, host.id));
  const { secret } = GAMES[gameType];
  /** Who is looking, in games where each player has a secret. */
  const [viewerId, setViewerId] = useState(host.id);

  const over = game.status !== "active";
  const waitingFor = [viewerId, host.id, GUEST.id].find((id) => canPlay(game, id)) ?? host.id;
  const passOn = Boolean(secret) && !over && waitingFor !== viewerId;
  // Without secrets the board always looks the same, whoever's turn it is.
  const seenBy = secret ? viewerId : host.id;
  const other = seenBy === host.id ? GUEST : host;
  const view = viewGame(game, seenBy, other);
  const mover = viewGame(game, waitingFor, other).state;
  if (view.state.type === "nova-flip" && mover.type === "nova-flip") view.state.allowed = mover.allowed;

  const nameOf = (id: string) => (id === host.id ? personName(host) : personName(GUEST));
  const names = { me: nameOf(seenBy), them: nameOf(other.id) };
  const status =
    !over ? `${nameOf(waitingFor)}'s turn`
    : game.winnerId ? `${nameOf(game.winnerId)} won! 🎉`
    : GAMES[gameType].together ? "You did it together! 💜"
    : "It's a draw! 🤝";

  const move = (value: unknown) => {
    try {
      setGame((current) => ({ ...current, ...applyMove(current, waitingFor, value) }));
    } catch (error) {
      if (!(error instanceof InvalidMove)) throw error;
      toast({ title: "That didn't work", description: error.message, variant: "destructive" });
    }
  };

  return (
    <GameTable
      game={view}
      me={seenBy === host.id ? host : GUEST}
      names={names}
      status={status}
      canPlay={!over}
      onMove={move}
      cover={passOn && (
        <div className="text-center py-10 space-y-4" data-testid="pass-on">
          <p className="text-4xl">🤫</p>
          <p className="text-lg text-foreground">Pass the device to {nameOf(waitingFor)}</p>
          <Button className="bg-gradient-to-r from-primary to-accent glow-button" onClick={() => setViewerId(waitingFor)} data-testid="button-ready">
            I'm {nameOf(waitingFor)}, show me
          </Button>
        </div>
      ) || undefined}
      footer={over && (
        <div className="space-y-4">
        <Button
          className="bg-gradient-to-r from-primary to-accent glow-button"
          onClick={() => { setGame(newGame(gameType, host.id)); setViewerId(host.id); }}
          data-testid="button-rematch"
        >
          Play again
        </Button>
        {host.id === VISITOR.id && (
          <p className="text-sm text-muted-foreground">
            Want to play from afar too? <Link href="/auth?tab=register" className="text-primary underline" data-testid="link-join">Create a free account</Link>
          </p>
        )}
        </div>
      )}
    />
  );
}

export default function SameScreen() {
  const { gameType } = useParams<{ gameType: string }>();
  const { user, isLoading } = useAuth();
  const type = GAME_TYPES.find((known) => known === gameType);
  if (!type) return <NotFound />;
  if (isLoading) return <PageSkeleton />;
  const host = user ?? VISITOR;
  return <SameScreenGame key={`${type}-${host.id}`} gameType={type} host={host} />;
}
