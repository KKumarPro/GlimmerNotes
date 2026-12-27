import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { Link } from "wouter";
import { GAMES, type GameView } from "@shared/games";
import type { UserSummary } from "@shared/schema";
import { GameBoard } from "@/components/GameBoards";
import { Layout } from "@/components/Layout";
import { PersonAvatar } from "@/components/PersonAvatar";
import { PlayersStage3D } from "@/components/PlayersStage3D";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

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
}

/** The two players, the board, and what is going on. */
export function GameTable({ game, me, names, status, canPlay, onMove, cover, footer }: GameTableProps) {
  const { label } = GAMES[game.gameType];
  return (
    <Layout hideAssistant>
      <div className="max-w-3xl mx-auto px-4 py-8">
        <Button asChild variant="ghost" size="sm" className="mb-4">
          <Link href="/games"><ArrowLeft className="w-4 h-4 mr-2" />All games</Link>
        </Button>
        <Card className="glassmorphism overflow-hidden" data-testid="card-game">
          <div className="relative">
            <PlayersStage3D key={game.opponent.id} game={game} myId={me.id} />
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
          </CardHeader>
          <CardContent className="space-y-6">
            {cover ?? <GameBoard state={game.state} names={names} canPlay={canPlay} onMove={onMove} />}
            <div className="text-center">{footer}</div>
          </CardContent>
        </Card>
      </div>
    </Layout>
  );
}
