import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Link } from "wouter";
import {
  BellRing, CheckCircle2, Circle, Gamepad2, Heart, HeartHandshake, Mail, MessageCircle, Sparkles, Star, UserPlus, Users, Zap,
} from "lucide-react";
import type { DashboardData, DashboardDay, FriendWithDetails, PetWithPartner } from "@shared/schema";
import { PET_STAGES, petStage } from "@shared/pets";
import { ActivityGraph } from "@/components/ActivityGraph";
import { FriendshipScore } from "@/components/FriendshipScore";
import { Layout } from "@/components/Layout";
import { ContentSkeleton, ErrorState } from "@/components/PageStates";
import { usePush } from "@/components/NotificationBell";
import { PersonAvatar, personName } from "@/components/PersonAvatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import { splitPhoto } from "@/lib/photos";
import { apiRequest } from "@/lib/queryClient";
import { cn } from "@/lib/utils";

function StatCard({ href, icon, value, label, note, delay, id, className }: {
  href: string; icon: JSX.Element; value: number | string; label: string; note?: string; delay: number; id: string; className?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.6, delay }}
      whileHover={{ y: -4 }}
    >
      <Link href={href} className="block h-full rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <Card className="glassmorphism text-center h-full" data-testid={`card-${id}`}>
          <CardContent className="pt-6">
            <div className={cn("w-12 h-12 mx-auto mb-4 rounded-full bg-gradient-to-r from-primary to-accent flex items-center justify-center text-white", className)}>
              {icon}
            </div>
            <h3 className="text-2xl font-bold text-foreground mb-1" data-testid={`text-${id}`}>{value}</h3>
            <p className="text-sm text-muted-foreground">{label}</p>
            {note && <p className="text-xs text-muted-foreground mt-1">{note}</p>}
          </CardContent>
        </Card>
      </Link>
    </motion.div>
  );
}

/** Small things to do together, and which of them are done today. */
function Today({ today, hasFriends }: { today: DashboardDay; hasFriends: boolean }) {
  const tasks = [
    { label: "Come online", done: true, href: "/" },
    { label: "Care for your pet", done: today.care > 0, href: "/pet" },
    { label: hasFriends ? "Say something nice to a friend" : "Add your first friend", done: today.messages > 0, href: hasFriends ? "/chat" : "/friends" },
    { label: "Save a memory", done: today.memories > 0, href: "/memory-orb" },
    { label: "Play a game together", done: today.games > 0, href: "/games" },
  ];
  const done = tasks.filter((task) => task.done).length;
  return (
    <Card className="glassmorphism h-full" data-testid="card-today">
      <CardHeader>
        <CardTitle className="text-xl font-semibold text-foreground flex justify-between items-center">
          Today
          <span className="text-sm font-normal text-muted-foreground">{done} of {tasks.length}</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-1">
        <Progress value={(done / tasks.length) * 100} className="h-2 mb-4" aria-label="Done today" />
        {tasks.map((task) => (
          <Link key={task.label} href={task.href} className="flex items-center gap-3 p-2 rounded-lg hover:bg-muted/40 transition-colors">
            {task.done
              ? <CheckCircle2 className="w-5 h-5 shrink-0 text-accent" aria-label="Done" />
              : <Circle className="w-5 h-5 shrink-0 text-muted-foreground" aria-label="Not yet" />}
            <span className={task.done ? "text-muted-foreground" : "text-foreground"}>{task.label}</span>
          </Link>
        ))}
        {done === tasks.length && <p className="text-sm text-foreground pt-2">A perfect day together. 💜</p>}
      </CardContent>
    </Card>
  );
}

function Friendship({ friendship, isPartner }: { friendship: FriendWithDetails; isPartner: boolean }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { friend, online, points, streakCount } = friendship;
  const name = personName(friend);
  const thinkOf = useMutation({
    mutationFn: () => apiRequest("POST", `/api/chat/${friend.id}`, { content: "💜 I'm thinking of you" }),
    onSuccess: () => {
      for (const key of ["/api/dashboard", "/api/friends", "/api/chat"]) queryClient.invalidateQueries({ queryKey: [key] });
      toast({ title: `${name} knows you're thinking of them 💜` });
    },
    onError: (error: Error) => toast({ title: "Not sent", description: error.message, variant: "destructive" }),
  });

  return (
    <div className="p-4 bg-muted/30 rounded-xl space-y-3" data-testid="friendship-item">
      <div className="flex items-center gap-3">
        <PersonAvatar person={friend} online={online} className="w-11 h-11" />
        <div className="min-w-0 flex-1">
          <p className="font-medium text-foreground truncate">{name}{isPartner && " 💜"}</p>
          <p className="text-xs text-muted-foreground flex items-center">
            <Zap className="w-3 h-3 mr-1" />{streakCount} day streak{isPartner && " · co-care partner"}
          </p>
        </div>
        <div className="flex">
          <Button size="sm" variant="ghost" className="p-2" disabled={thinkOf.isPending} onClick={() => thinkOf.mutate()}
            aria-label={`Tell ${name} you're thinking of them`} title="Thinking of you" data-testid="button-think-of">
            <Heart className="w-4 h-4 text-accent" />
          </Button>
          <Button asChild size="sm" variant="ghost" className="p-2">
            <Link href={`/chat/${friend.id}`} aria-label={`Chat with ${name}`}><MessageCircle className="w-4 h-4" /></Link>
          </Button>
          <Button asChild size="sm" variant="ghost" className="p-2">
            <Link href={`/games?friend=${friend.id}`} aria-label={`Play with ${name}`}><Gamepad2 className="w-4 h-4" /></Link>
          </Button>
        </div>
      </div>
      <FriendshipScore points={points} />
    </div>
  );
}

function PetCard({ pet }: { pet: PetWithPartner }) {
  const partner = pet.coCarePartner && personName(pet.coCarePartner);
  const hours = pet.hatchesAt ? Math.max(1, Math.ceil((new Date(pet.hatchesAt).getTime() - Date.now()) / 3_600_000)) : 0;
  const bars = [["Health", pet.health], ["Happiness", pet.happiness ?? 50], ["Energy", pet.energy ?? 50], ["Bond", pet.bond ?? 30]] as const;
  return (
    <Card className="glassmorphism h-full" data-testid="card-pet">
      <CardHeader>
        <CardTitle className="text-xl font-semibold text-foreground">
          {pet.egg ? "🥚 Your egg" : pet.name}
          <span className="block text-sm font-normal text-muted-foreground mt-1">
            {pet.egg ? "A Nuvari is growing inside" : `${PET_STAGES[petStage(pet.level ?? 1)].name}, feeling ${(pet.mood ?? "fine").toLowerCase()}`}
            {partner && ` · raised with ${partner}`}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {pet.egg ? (
          <p className="text-foreground">
            {pet.egg.ready ? "It's ready to hatch!" : hours >= 48 ? `Hatches in about ${Math.round(hours / 24)} days.` : `Hatches in about ${hours} hour${hours > 1 ? "s" : ""}.`}
          </p>
        ) : bars.map(([label, value]) => (
          <div key={label} className="flex items-center gap-3 text-sm">
            <span className="w-20 text-muted-foreground">{label}</span>
            <Progress value={value} className="h-2 flex-1" aria-label={label} />
            <span className="w-10 text-right text-muted-foreground tabular-nums">{value}%</span>
          </div>
        ))}
        <Button asChild className="w-full bg-gradient-to-r from-primary to-accent glow-button">
          <Link href="/pet">
            {pet.egg ? (pet.egg.ready ? "Hatch it" : "Keep it warm") : pet.health < 40 ? "It needs you!" : "Take care of it"}
          </Link>
        </Button>
        {!partner && (
          <Link href="/pet" className="flex items-center justify-center gap-2 text-sm text-muted-foreground hover:text-foreground">
            <HeartHandshake className="w-4 h-4" /> Choose a best friend to raise it with
          </Link>
        )}
      </CardContent>
    </Card>
  );
}

function Remember({ memory, isOwn }: { memory: NonNullable<DashboardData["remember"]>; isOwn: boolean }) {
  const { text, photo } = splitPhoto(memory.content);
  return (
    <Link href={`/memory-orb?memory=${memory.id}`} className="block h-full rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <Card className="glassmorphism h-full overflow-hidden hover:bg-muted/20 transition-colors" data-testid="card-remember">
        {photo && <img src={photo} alt="" className="w-full h-36 object-cover" />}
        <CardHeader>
          <CardTitle className="text-xl font-semibold text-foreground">
            ✨ Do you remember?
            <span className="block text-sm font-normal text-muted-foreground mt-1">
              {isOwn ? "Your memory" : `From ${personName(memory.author)}`}
              {memory.createdAt && `, ${new Date(memory.createdAt).toLocaleDateString([], { day: "numeric", month: "long", year: "numeric" })}`}
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="font-medium text-foreground">{memory.title}</p>
          <p className="text-muted-foreground line-clamp-3">{text}</p>
        </CardContent>
      </Card>
    </Link>
  );
}

export default function Dashboard() {
  const push = usePush();
  const { data, isLoading, error } = useQuery<DashboardData>({
    queryKey: ["/api/dashboard"],
  });

  if (isLoading) return <Layout><ContentSkeleton /></Layout>;
  if (error || !data) return <Layout><ErrorState error={error} /></Layout>;

  const { user, activities, days, pet, closest, remember, gamesWaiting, requestsWaiting } = data;
  const today = days[days.length - 1];
  const activeDays = days.filter((day) => day.status === "online" || day.status === "today").length;
  const possibleDays = days.filter((day) => day.status !== "before").length;
  const waiting = [
    requestsWaiting > 0 && { href: "/friends", icon: <UserPlus className="w-4 h-4" />, text: `${requestsWaiting} friend request${requestsWaiting > 1 ? "s" : ""}` },
    user.emailVerifiedAt === null && { href: "/account#email", icon: <Mail className="w-4 h-4" />, text: "Confirm your email" },
    gamesWaiting > 0 && { href: "/games", icon: <Gamepad2 className="w-4 h-4" />, text: `${gamesWaiting} game${gamesWaiting > 1 ? "s wait" : " waits"} for you` },
  ].filter((item) => item !== false);

  return (
    <Layout>
      <div className="py-12 min-h-screen">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            className="text-center mb-8"
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >
            <h1 className="text-4xl sm:text-5xl font-bold text-foreground mb-4">
              Welcome back,{" "}
              <span className="bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent" data-testid="text-username">
                {user?.displayName || user?.username || "Cosmic Explorer"}
              </span>
            </h1>
            <p className="text-lg text-muted-foreground">Your cosmic journey continues...</p>
          </motion.div>

          {(waiting.length > 0 || push.state === "off") && (
            <div className="flex flex-wrap justify-center gap-3 mb-8" data-testid="waiting">
              {waiting.map(({ href, icon, text }) => (
                <Link key={href} href={href} className="glassmorphism rounded-full px-4 py-2 text-sm text-foreground flex items-center gap-2 hover:bg-muted/40">
                  {icon}{text}
                </Link>
              ))}
              {push.state === "off" && (
                <button type="button" disabled={push.busy} onClick={() => void push.toggle()} data-testid="button-push-hint"
                  className="glassmorphism rounded-full px-4 py-2 text-sm text-foreground flex items-center gap-2 hover:bg-muted/40">
                  <BellRing className="w-4 h-4" />Turn on notifications
                </button>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 mb-6">
            <StatCard id="current-streak" href="/friends" icon={<Zap className="w-6 h-6" />} className="animate-pulse-glow" delay={0.1}
              value={user.currentStreak || 0} label="Day Streak" note={`Best: ${user.longestStreak ?? 0}`} />
            <StatCard id="memories-count" href="/memory-orb" icon={<Star className="w-6 h-6" />} className="animate-float" delay={0.2}
              value={data.memories} label="Memories" />
            <StatCard id="friends-count" href="/friends" icon={<Users className="w-6 h-6" />} delay={0.3}
              value={data.friends} label="Friends" />
            <StatCard id="pet-level" href="/pet" icon={<Heart className="w-6 h-6" />} className="animate-pulse-glow" delay={0.4}
              value={pet?.egg ? "🥚" : data.petLevel} label={pet?.egg ? "Pet in its egg" : "Pet Level"} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
            <Card className="glassmorphism lg:col-span-2 min-w-0" data-testid="card-activity-graph">
              <CardHeader>
                <CardTitle className="text-xl font-semibold text-foreground">
                  Your last two weeks
                  <span className="block text-sm font-normal text-muted-foreground mt-1">
                    You were here on {activeDays} of {possibleDays} day{possibleDays > 1 && "s"}
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent><ActivityGraph days={days} /></CardContent>
            </Card>
            <Today today={today} hasFriends={data.friends > 0} />
          </div>

          <div className={cn("grid grid-cols-1 gap-6 mb-6", remember ? "lg:grid-cols-3" : "lg:grid-cols-2")}>
            <Card className="glassmorphism" data-testid="card-closest">
              <CardHeader>
                <CardTitle className="text-xl font-semibold text-foreground">Closest to you</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {closest.length === 0 ? (
                  <div className="text-center py-6">
                    <p className="text-muted-foreground mb-4">Add your favourite person and grow from New Stars to Soulmates.</p>
                    <Button asChild><Link href="/friends">Find friends</Link></Button>
                  </div>
                ) : closest.map((friendship) => (
                  <Friendship key={friendship.id} friendship={friendship} isPartner={pet?.coCarePartner?.id === friendship.friend.id} />
                ))}
              </CardContent>
            </Card>
            {pet && <PetCard pet={pet} />}
            {remember && <Remember memory={remember} isOwn={remember.userId === user.id} />}
          </div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.6 }}
          >
            <Card className="glassmorphism" data-testid="card-recent-activity">
              <CardHeader>
                <CardTitle className="text-xl font-semibold text-foreground">Recent Activity</CardTitle>
              </CardHeader>
              <CardContent>
                {activities.length === 0 ? (
                  <div className="text-center py-8">
                    <Sparkles className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
                    <p className="text-muted-foreground">No recent activities. Start exploring the cosmos!</p>
                    <p className="text-sm text-muted-foreground mt-2">Create memories, care for your pet, or connect with friends to see your activity here.</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {activities.map((activity, index) => (
                      <motion.div
                        key={activity.id}
                        className="flex items-center space-x-4 p-4 bg-muted/30 rounded-xl"
                        initial={{ opacity: 0, x: -20 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ duration: 0.4, delay: index * 0.1 }}
                        data-testid={`activity-item-${index}`}
                      >
                        <div className="w-10 h-10 rounded-full bg-gradient-to-r from-primary to-accent flex items-center justify-center">
                          {activity.type === "memory_shared" && <Star className="w-5 h-5 text-white" />}
                          {activity.type === "friend_added" && <Users className="w-5 h-5 text-white" />}
                          {activity.type === "pet_interaction" && <Heart className="w-5 h-5 text-white" />}
                          {activity.type === "game_played" && <Sparkles className="w-5 h-5 text-white" />}
                        </div>
                        <div className="flex-1">
                          <p className="text-foreground font-medium" data-testid={`activity-description-${index}`}>
                            {activity.description}
                          </p>
                          <p className="text-sm text-muted-foreground">
                            {activity.createdAt ? new Date(activity.createdAt).toLocaleString() : ''}
                          </p>
                        </div>
                      </motion.div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </motion.div>
        </div>
      </div>
    </Layout>
  );
}
