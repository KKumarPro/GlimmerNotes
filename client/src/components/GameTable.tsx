import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { Link } from "wouter";
import { GAMES, type GameView } from "@shared/games";
import type { UserSummary } from "@shared/schema";
import { GameBoard } from "@/components/GameBoards";
import { Layout } from "@/components/Layout";
import { PersonAvatar } from "@/components/PersonAvatar";
import { PlayersStage3D } from "@/components/PlayersStage3D";
import { SpeechBubble } from "@/components/games/Companion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";

interface GameTableProps {
  game: GameView;
  /** Whoever looks at the game, and their name in it. */
  me: UserSummary;
  names: { me: string; them: string };
  status: string;
  canPlay: boolean;
  onMove: (move: unknown) => void;
  /** Shown instead of the board, for example while a phone is passed on. */
  cover?: ReactNode;
  footer: ReactNode;
  /** What the other player is doing. */
  live?: ReactNode;
  /** Next to the board, or below it on a phone. */
  side?: ReactNode;
  bubbles?: { mine: string | null; theirs: string | null };
}

/** The two players, the board, and what is going on. */
export function GameTable({ game, me, names, status, canPlay, onMove, cover, footer, live, side, bubbles }: GameTableProps) {
  const { user } = useAuth();
  const { label } = GAMES[game.gameType];
  return (
    <Layout hideAssistant>
      <div className={cn("mx-auto px-4 py-8", side ? "max-w-6xl" : "max-w-3xl")}>
        <Button asChild variant="ghost" size="sm" className="mb-4">
          <Link href={user ? "/games" : "/try"}><ArrowLeft className="w-4 h-4 mr-2" />All games</Link>
        </Button>
        <div className={cn(side && "grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_21rem] gap-6 items-start")}>
        <Card className="glassmorphism overflow-hidden min-w-0" data-testid="card-game">
          <div className="relative">
            <PlayersStage3D key={game.opponent.id} game={game} myId={me.id} />
            <SpeechBubble text={bubbles?.mine ?? null} />
            <SpeechBubble right text={bubbles?.theirs ?? null} />
            <div className="absolute inset-x-0 bottom-0 flex justify-between p-3 sm:px-6 text-sm font-medium text-white">
              {[{ person: me, name: names.me }, { person: game.opponent, name: names.them }].map(({ person, name }) => (
                <span key={person.id} className="glassmorphism rounded-full flex items-center gap-2 py-1 pl-1 pr-3 max-w-[45%]">
                  <PersonAvatar person={person} className="w-7 h-7" />
                  <span className="truncate">{name}</span>
                </span>
              ))}
            </div>
          </div>
          <CardHeader className="text-center">
            <CardTitle className="text-2xl text-foreground">{label}</CardTitle>
            <p className="text-muted-foreground">{names.me} and {names.them}</p>
            <div aria-live="polite">
              <Badge variant={game.myTurn || game.result === "won" || game.result === "together" ? "default" : "secondary"} data-testid="game-status">
                {status}
              </Badge>
            </div>
            {live && <div className="pt-2">{live}</div>}
          </CardHeader>
          <CardContent className="space-y-6">
            {cover ?? <GameBoard state={game.state} names={names} canPlay={canPlay} onMove={onMove} />}
            <div className="text-center">{footer}</div>
          </CardContent>
        </Card>
        {side}
        </div>
      </div>
    </Layout>
  );
}
