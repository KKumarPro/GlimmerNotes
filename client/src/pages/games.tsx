import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Link, useLocation, useSearch } from "wouter";
import { Layout } from "@/components/Layout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ErrorState } from "@/components/PageStates";
import { personName } from "@/components/PersonAvatar";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { Heart, Trophy, Users } from "lucide-react";
import { GAMES, GAME_TYPES, type GameType, type GameView } from "@shared/games";
import type { FriendWithDetails } from "@shared/schema";

/** The two of them share one device, so nobody has to be invited. */
const SAME_SCREEN = "same-screen";

const SECTIONS: { title: string; icon: JSX.Element; types: GameType[] }[] = [
  {
    title: "Made for two",
    icon: <Heart className="w-5 h-5 mr-2 text-accent" />,
    types: ["know-me", "doodle-guess", "this-or-that", "mind-meld", "truth-or-dare", "secret-word"],
  },
  {
    title: "Boards and cards",
    icon: <Trophy className="w-5 h-5 mr-2 text-primary" />,
    types: GAME_TYPES.slice(6),
  },
];

export default function Games() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [, navigate] = useLocation();
  // The Friends page links here with the friend already chosen.
  const [chosenId, setChosenId] = useState(new URLSearchParams(useSearch()).get("friend"));

  const { data: games = [], error: gamesError } = useQuery<GameView[]>({ queryKey: ["/api/games"] });
  const { data: friends = [], error: friendsError, isLoading } = useQuery<FriendWithDetails[]>({
    queryKey: ["/api/friends"],
  });
  const acceptedFriends = friends.filter((f) => f.status === "accepted").sort((a, b) => b.points - a.points);
  const opponentId = chosenId ?? acceptedFriends[0]?.friend.id ?? SAME_SCREEN;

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

  const start = (type: GameType) =>
    opponentId === SAME_SCREEN ? navigate(`/games/same-screen/${type}`) : createGameMutation.mutate(type);

  return (
    <Layout>
      <div className="py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <motion.div
            className="text-center mb-12"
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >
            <h1 className="text-4xl font-bold text-foreground mb-4">Games Hub</h1>
            <p className="text-lg text-muted-foreground">Play together across the cosmos</p>
          </motion.div>

          {(gamesError || friendsError) && <ErrorState error={gamesError ?? friendsError} />}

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
                      <span className="block font-medium text-foreground">{GAMES[game.gameType].label}</span>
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

          <Card className="glassmorphism" data-testid="card-play-with">
            <CardHeader>
              <CardTitle className="text-xl text-foreground flex items-center">
                <Users className="w-6 h-6 mr-2 text-primary" />
                Who are you playing with?
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col sm:flex-row sm:items-center gap-4">
              <Select value={isLoading ? "" : opponentId} onValueChange={setChosenId}>
                <SelectTrigger className="bg-input border-border sm:w-80" aria-label="Opponent" data-testid="select-opponent">
                  <SelectValue placeholder="Loading..." />
                </SelectTrigger>
                <SelectContent>
                  {acceptedFriends.map(({ friend, online }) => (
                    <SelectItem key={friend.id} value={friend.id}>
                      {personName(friend)}{online && " (online)"}
                    </SelectItem>
                  ))}
                  <SelectItem value={SAME_SCREEN}>👥 Two of us on this device</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-sm text-muted-foreground">
                {opponentId === SAME_SCREEN
                  ? acceptedFriends.length > 0
                    ? "Sit together and take turns on this screen."
                    : <>Sit together and take turns on this screen, or <Link href="/friends" className="text-primary underline">add a friend</Link> to play from afar.</>
                  : "They don't have to be online. The game waits for their move."}
              </p>
            </CardContent>
          </Card>

          {SECTIONS.map(({ title, icon, types }) => (
            <Card key={title} className="glassmorphism">
              <CardHeader>
                <CardTitle className="text-xl text-foreground flex items-center">{icon}{title}</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {types.map((type) => (
                  <button
                    key={type}
                    type="button"
                    disabled={isLoading || createGameMutation.isPending}
                    onClick={() => start(type)}
                    className="glassmorphism rounded-xl p-4 flex items-center gap-4 text-left transition-colors enabled:hover:bg-muted/50 disabled:opacity-50"
                    data-testid={`button-start-${type}`}
                  >
                    <span className="w-12 h-12 shrink-0 bg-gradient-to-r from-primary to-accent rounded-xl flex items-center justify-center text-2xl">
                      {GAMES[type].icon}
                    </span>
                    <span>
                      <span className="block font-semibold text-foreground">{GAMES[type].label}</span>
                      <span className="block text-sm text-muted-foreground">{GAMES[type].description}</span>
                    </span>
                  </button>
                ))}
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </Layout>
  );
}
