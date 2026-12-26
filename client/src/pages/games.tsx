import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Link, useLocation, useSearch } from "wouter";
import { Layout } from "@/components/Layout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ErrorState } from "@/components/PageStates";
import { personName } from "@/components/PersonAvatar";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { Gamepad2, ExternalLink, Puzzle, Target, Sparkles, Trophy, Users } from "lucide-react";
import { GAME_LABELS, GAME_TYPES, type GameType, type GameView } from "@shared/games";
import type { FriendWithDetails } from "@shared/schema";
import Snowfall from "react-snowfall";

const friendGames: Record<GameType, { icon: string; description: string }> = {
  "tic-tac-toe": { icon: "⭕", description: "Three in a row wins" },
  "rock-paper-scissors": { icon: "✂️", description: "First to three rounds" },
  "cosmic-cards": { icon: "🃏", description: "High card, first to five" },
};

const msnGamesUrl = "https://www.msn.com/en-in/play";

const featuredGames = [
  {
    id: "solitaire",
    name: "Solitaire",
    description: "Classic card game - relaxing and timeless",
    icon: "🃏",
    url: `${msnGamesUrl}?gameId=solitaire`,
  },
  {
    id: "mahjong",
    name: "Mahjong",
    description: "Match tiles in this ancient puzzle game",
    icon: "🀄",
    url: `${msnGamesUrl}?gameId=mahjong`,
  },
  {
    id: "wordament",
    name: "Wordament",
    description: "Find words in a letter grid challenge",
    icon: "📝",
    url: `${msnGamesUrl}?gameId=wordament`,
  },
  {
    id: "sudoku",
    name: "Sudoku",
    description: "Number puzzle for brain training",
    icon: "🔢",
    url: `${msnGamesUrl}?gameId=sudoku`,
  },
  {
    id: "jigsaw",
    name: "Jigsaw Puzzles",
    description: "Beautiful picture puzzles to solve",
    icon: "🧩",
    url: `${msnGamesUrl}?gameId=jigsaw`,
  },
  {
    id: "trivia",
    name: "Trivia Games",
    description: "Test your knowledge on various topics",
    icon: "❓",
    url: `${msnGamesUrl}?gameId=trivia`,
  },
];

function FriendGames() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [, navigate] = useLocation();
  // The Friends page links here with the friend already chosen.
  const [opponentId, setOpponentId] = useState(new URLSearchParams(useSearch()).get("friend") ?? "");

  const { data: games = [], error: gamesError } = useQuery<GameView[]>({ queryKey: ["/api/games"] });
  const { data: friends = [], error: friendsError, isLoading } = useQuery<FriendWithDetails[]>({
    queryKey: ["/api/friends"],
  });
  const acceptedFriends = friends.filter((f) => f.status === "accepted");

  const createGameMutation = useMutation({
    mutationFn: async (gameType: GameType): Promise<GameView> =>
      (await apiRequest("POST", "/api/games", { gameType, opponentId })).json(),
    onSuccess: (game) => {
      queryClient.setQueryData(["/api/games", game.id], game);
      queryClient.invalidateQueries({ queryKey: ["/api/games"], exact: true });
      navigate(`/games/${game.id}`);
    },
    onError: (error: Error) => {
      toast({ title: "Couldn't start the game", description: error.message, variant: "destructive" });
    },
  });

  if (gamesError || friendsError) return <ErrorState error={gamesError ?? friendsError} />;

  return (
    <div className="space-y-8 mb-12">
      {games.length > 0 && (
        <Card className="glassmorphism" data-testid="card-active-games">
          <CardHeader>
            <CardTitle className="text-xl text-foreground">Your Active Games</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {games.map((game, index) => (
              <Link
                key={game.id}
                href={`/games/${game.id}`}
                className="flex items-center justify-between gap-4 p-4 bg-muted/30 hover:bg-muted/50 rounded-xl transition-colors"
                data-testid={`active-game-${index}`}
              >
                <span>
                  <span className="block font-medium text-foreground">{GAME_LABELS[game.gameType]}</span>
                  <span className="block text-sm text-muted-foreground">with {personName(game.opponent)}</span>
                </span>
                <Badge variant={game.myTurn ? "default" : "secondary"} className="shrink-0">
                  {game.myTurn ? "Your turn" : "Waiting"}
                </Badge>
              </Link>
            ))}
          </CardContent>
        </Card>
      )}

      <Card className="glassmorphism" data-testid="card-friend-games">
        <CardHeader>
          <CardTitle className="text-xl text-foreground flex items-center">
            <Users className="w-6 h-6 mr-2 text-primary" />
            Challenge a Friend
          </CardTitle>
        </CardHeader>
        <CardContent>
          {!isLoading && acceptedFriends.length === 0 ? (
            <div className="text-center py-6">
              <p className="text-muted-foreground mb-4">Add a friend to play together.</p>
              <Button asChild><Link href="/friends">Find friends</Link></Button>
            </div>
          ) : (
            <>
              <Select value={opponentId} onValueChange={setOpponentId}>
                <SelectTrigger className="bg-input border-border mb-6 sm:w-72" aria-label="Opponent" data-testid="select-opponent">
                  <SelectValue placeholder="Choose a friend" />
                </SelectTrigger>
                <SelectContent>
                  {acceptedFriends.map(({ friend, online }) => (
                    <SelectItem key={friend.id} value={friend.id}>
                      {personName(friend)}{online && " (online)"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {GAME_TYPES.map((type) => (
                  <button
                    key={type}
                    type="button"
                    disabled={!opponentId || createGameMutation.isPending}
                    onClick={() => createGameMutation.mutate(type)}
                    className="glassmorphism rounded-xl p-4 flex items-center gap-4 text-left transition-colors enabled:hover:bg-muted/50 disabled:opacity-50"
                    data-testid={`button-start-${type}`}
                  >
                    <span className="w-12 h-12 shrink-0 bg-gradient-to-r from-primary to-accent rounded-xl flex items-center justify-center text-2xl">
                      {friendGames[type].icon}
                    </span>
                    <span>
                      <span className="block font-semibold text-foreground">{GAME_LABELS[type]}</span>
                      <span className="block text-sm text-muted-foreground">{friendGames[type].description}</span>
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function Games() {
  const [hoveredGame, setHoveredGame] = useState<string | null>(null);

  const openGame = (url: string) => {
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <Layout>
      <div className="py-12">
        <Snowfall color="#82C3D9"/>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            className="text-center mb-12"
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >
            <h1 className="text-4xl font-bold text-foreground mb-4">Games Hub</h1>
            <p className="text-lg text-muted-foreground">Play together across the cosmos</p>
          </motion.div>

          <FriendGames />

          <motion.div
            className="mb-12"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.1 }}
          >
            <Card className="glassmorphism" data-testid="card-msn-games">
              <CardHeader>
                <CardTitle className="text-xl text-foreground flex items-center">
                  <Sparkles className="w-6 h-6 mr-2 text-primary" />
                  MSN Games Collection
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-muted-foreground mb-6">
                  Explore hundreds of free games! Click on any game below or visit the full collection.
                </p>
                
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
                  {featuredGames.map((game, index) => (
                    <motion.div
                      key={game.id}
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.4, delay: index * 0.1 }}
                      onMouseEnter={() => setHoveredGame(game.id)}
                      onMouseLeave={() => setHoveredGame(null)}
                    >
                      <Card 
                        className={`glassmorphism cursor-pointer transition-all ${
                          hoveredGame === game.id ? 'bg-muted/30 scale-105' : ''
                        }`}
                        onClick={() => openGame(game.url)}
                        data-testid={`game-card-${game.id}`}
                      >
                        <CardContent className="p-4">
                          <div className="flex items-center space-x-4">
                            <div className="w-12 h-12 bg-gradient-to-r from-primary to-accent rounded-xl flex items-center justify-center text-2xl">
                              {game.icon}
                            </div>
                            <div className="flex-1">
                              <h3 className="font-semibold text-foreground">{game.name}</h3>
                              <p className="text-sm text-muted-foreground">{game.description}</p>
                            </div>
                            <ExternalLink className="w-5 h-5 text-muted-foreground" />
                          </div>
                        </CardContent>
                      </Card>
                    </motion.div>
                  ))}
                </div>

                <Button
                  onClick={() => openGame(msnGamesUrl)}
                  className="w-full bg-gradient-to-r from-primary to-accent hover:from-primary/90 hover:to-accent/90 glow-button"
                  data-testid="button-explore-all"
                >
                  <Gamepad2 className="w-5 h-5 mr-2" />
                  Explore All MSN Games
                  <ExternalLink className="w-4 h-4 ml-2" />
                </Button>
              </CardContent>
            </Card>
          </motion.div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-12">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.2 }}
            >
              <Card className="glassmorphism text-center h-full" data-testid="card-puzzle-games">
                <CardContent className="p-6">
                  <div className="w-16 h-16 mx-auto mb-4 bg-gradient-to-r from-primary to-accent rounded-2xl flex items-center justify-center">
                    <Puzzle className="w-8 h-8 text-white" />
                  </div>
                  <h3 className="text-lg font-semibold text-foreground mb-2">Puzzle Games</h3>
                  <p className="text-muted-foreground text-sm mb-4">Challenge your mind with logic puzzles</p>
                  <Button
                    variant="outline"
                    className="w-full glassmorphism border-border"
                    onClick={() => openGame(`${msnGamesUrl}?category=puzzle`)}
                    data-testid="button-puzzle-games"
                  >
                    Play Puzzles
                    <ExternalLink className="w-4 h-4 ml-2" />
                  </Button>
                </CardContent>
              </Card>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.3 }}
            >
              <Card className="glassmorphism text-center h-full" data-testid="card-action-games">
                <CardContent className="p-6">
                  <div className="w-16 h-16 mx-auto mb-4 bg-gradient-to-r from-accent to-primary rounded-2xl flex items-center justify-center">
                    <Target className="w-8 h-8 text-white" />
                  </div>
                  <h3 className="text-lg font-semibold text-foreground mb-2">Action Games</h3>
                  <p className="text-muted-foreground text-sm mb-4">Fast-paced games for quick fun</p>
                  <Button
                    variant="outline"
                    className="w-full glassmorphism border-border"
                    onClick={() => openGame(`${msnGamesUrl}?category=action`)}
                    data-testid="button-action-games"
                  >
                    Play Action
                    <ExternalLink className="w-4 h-4 ml-2" />
                  </Button>
                </CardContent>
              </Card>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.4 }}
            >
              <Card className="glassmorphism text-center h-full" data-testid="card-card-games">
                <CardContent className="p-6">
                  <div className="w-16 h-16 mx-auto mb-4 bg-gradient-to-r from-primary to-accent rounded-2xl flex items-center justify-center">
                    <Trophy className="w-8 h-8 text-white" />
                  </div>
                  <h3 className="text-lg font-semibold text-foreground mb-2">Card Games</h3>
                  <p className="text-muted-foreground text-sm mb-4">Classic card games collection</p>
                  <Button
                    variant="outline"
                    className="w-full glassmorphism border-border"
                    onClick={() => openGame(`${msnGamesUrl}?category=cards`)}
                    data-testid="button-card-games"
                  >
                    Play Cards
                    <ExternalLink className="w-4 h-4 ml-2" />
                  </Button>
                </CardContent>
              </Card>
            </motion.div>
          </div>

          <motion.div
            className="mt-12 text-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, delay: 0.6 }}
          >
            <p className="text-muted-foreground text-sm">
              The MSN games above are provided by Microsoft and open in a new tab.
            </p>
          </motion.div>
        </div>
      </div>
    </Layout>
  );
}
