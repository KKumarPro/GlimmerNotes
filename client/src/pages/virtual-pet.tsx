import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Layout } from "@/components/Layout";
import { VirtualPet3D } from "@/components/VirtualPet3D";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmButton } from "@/components/ConfirmButton";
import { PersonAvatar, personName } from "@/components/PersonAvatar";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Heart, Zap, Users, Coffee, Gamepad2, Moon, Dumbbell, UserPlus, Activity, Egg, Flame, Pencil } from "lucide-react";
import { ContentSkeleton, ErrorState } from "@/components/PageStates";
import { Link } from "wouter";
import { HATCH_HOURS, paletteFor, PET_STAGES, petStage, WARM_HOURS } from "@shared/pets";
import type { PartnerCandidate, PetWithPartner } from "@shared/schema";
import { HATCH_SECONDS } from "@/components/pet/egg";
import type { PetAction, PetState } from "@/components/pet/nuvari";

const HOUR_MS = 60 * 60_000;

/** "2 days 5 hours", "3 hours 20 min" */
function timeLeft(ms: number) {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  const [days, hours] = [Math.floor(minutes / 1440), Math.floor((minutes % 1440) / 60)];
  const part = (n: number, unit: string) => (n > 0 ? `${n} ${unit}${n > 1 && unit !== "min" ? "s" : ""}` : "");
  return (days > 0 ? [part(days, "day"), part(hours, "hour")] : [part(hours, "hour"), part(minutes % 60, "min")])
    .filter(Boolean).join(" ");
}

/** The current time, refreshed often enough for a countdown in minutes. */
function useNow() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

function StatBar({ icon, label, value, id }: { icon: JSX.Element; label: string; value: number; id: string }) {
  return (
    <div className="flex justify-between items-center">
      <span className="text-foreground font-medium flex items-center">{icon}{label}</span>
      <div className="flex items-center space-x-2">
        <Progress value={value} className="w-24 sm:w-32" aria-label={label} data-testid={`progress-${id}`} />
        <span className="w-10 text-right text-sm text-muted-foreground">{value}%</span>
      </div>
    </div>
  );
}

/** Chooses one friend from the list to look after the pet together. */
function ChoosePartner({ onChosen }: { onChosen: () => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [friendId, setFriendId] = useState("");
  const { data: friends, isLoading, error } = useQuery<PartnerCandidate[]>({ queryKey: ["/api/pet/partners"] });

  const shareMutation = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/pet/co-care", { friendId })).json(),
    onSuccess: (pet: PetWithPartner) => {
      queryClient.setQueryData(["/api/pet"], pet);
      queryClient.invalidateQueries({ queryKey: ["/api/pet/partners"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      toast({
        title: "You're partners now! 💜",
        description: `You and ${pet.coCarePartner ? personName(pet.coCarePartner) : "your friend"} look after one pet together.`,
      });
      onChosen();
    },
    onError: (shareError: Error) => {
      toast({ title: "Couldn't share your pet", description: shareError.message, variant: "destructive" });
    },
  });

  if (error) return <ErrorState error={error} />;
  if (friends?.length === 0) {
    return (
      <div className="text-center space-y-4">
        <p className="text-muted-foreground">Add a friend first, then choose them here.</p>
        <Button asChild><Link href="/friends">Find friends</Link></Button>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <Select value={friendId} onValueChange={setFriendId} disabled={isLoading}>
        <SelectTrigger className="bg-input border-border h-12" aria-label="Best friend" data-testid="select-partner">
          <SelectValue placeholder={isLoading ? "Loading your friends..." : "Choose your best friend"} />
        </SelectTrigger>
        <SelectContent>
          {friends?.map((friend) => (
            <SelectItem key={friend.id} value={friend.id} disabled={!friend.available} data-testid={`partner-${friend.username}`}>
              <span className="flex items-center gap-3">
                <PersonAvatar person={friend} className="w-7 h-7 text-xs" />
                {personName(friend)}
                {!friend.available && " (already has a partner)"}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        onClick={() => shareMutation.mutate()}
        disabled={!friendId || shareMutation.isPending}
        className="w-full bg-gradient-to-r from-primary to-accent hover:from-primary/90 hover:to-accent/90 glow-button"
        data-testid="button-choose-partner"
      >
        <UserPlus className="w-4 h-4 mr-2" />
        {shareMutation.isPending ? "Sharing..." : "Make them my partner"}
      </Button>
    </div>
  );
}

export default function VirtualPet() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const now = useNow();
  const [naming, setNaming] = useState(false);
  const [petName, setPetName] = useState("");

  /** The care the pet is acting out right now. */
  const [petAction, setPetAction] = useState<PetState["action"]>(null);

  const { data: pet, isLoading, error } = useQuery<PetWithPartner | null>({
    queryKey: ["/api/pet"],
  });

  const petActionMutation = useMutation({
    mutationFn: async (action: PetAction) => {
      const response = await apiRequest("POST", "/api/pet/action", { action });
      return response.json();
    },
    // The pet reacts at once instead of waiting for the server.
    onMutate: (action) => setPetAction({ type: action }),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/pet"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      if (data.response) {
        toast({
          title: data.leveledUp ? `${data.pet.name} reached level ${data.pet.level}! 🎉` : data.pet.name,
          description: data.response,
        });
      }
    },
    onError: (error: Error) => {
      setPetAction(null);
      toast({
        title: "That didn't work",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const showPet = (updated: PetWithPartner) => {
    queryClient.setQueryData(["/api/pet"], updated);
    queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
  };
  const showError = (mutationError: Error) => {
    setPetAction(null);
    toast({ title: "That didn't work", description: mutationError.message, variant: "destructive" });
  };

  const warmMutation = useMutation({
    mutationFn: async (): Promise<PetWithPartner> => (await apiRequest("POST", "/api/pet/warm")).json(),
    onMutate: () => setPetAction({ type: "warm" }),
    onSuccess: (updated) => {
      showPet(updated);
      toast({ title: "So cosy! 🥚", description: "Your egg feels the warmth and will hatch a little sooner." });
    },
    onError: showError,
  });

  const hatchMutation = useMutation({
    mutationFn: async (name: string): Promise<PetWithPartner> => {
      const response = await apiRequest("POST", "/api/pet/hatch", { name: name || undefined });
      setNaming(false);
      setPetAction({ type: "hatch" });
      // The shell breaks first, then the pet comes out.
      await new Promise((resolve) => setTimeout(resolve, HATCH_SECONDS * 1000));
      return response.json();
    },
    onSuccess: (updated) => {
      setPetAction(null);
      showPet(updated);
      toast({ title: `Say hello to ${updated.name}! 🎉`, description: "Feed it, play with it, and watch it grow." });
    },
    onError: showError,
  });

  const renameMutation = useMutation({
    mutationFn: async (name: string): Promise<PetWithPartner> => (await apiRequest("PATCH", "/api/pet", { name })).json(),
    onSuccess: (updated) => {
      showPet(updated);
      setNaming(false);
    },
    onError: showError,
  });

  const endCoCareMutation = useMutation({
    mutationFn: () => apiRequest("DELETE", "/api/pet/co-care"),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/pet"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
    },
    onError: (error: Error) => {
      toast({ title: "That didn't work", description: error.message, variant: "destructive" });
    },
  });

  const egg = pet?.egg ?? null;
  const hatchesAt = pet?.hatchesAt ? new Date(pet.hatchesAt).getTime() : 0;
  const eggReady = egg !== null && hatchesAt <= now;
  const canWarm = egg !== null && !eggReady && (!egg.canWarmAt || new Date(egg.canWarmAt).getTime() <= now);
  /** In steps, because every new value builds the scene again. */
  const eggProgress = egg && (eggReady ? 1 : Math.floor((1 - (hatchesAt - now) / (HATCH_HOURS * HOUR_MS)) * 12) / 12);

  const handlePetAction = (action: PetAction) => {
    petActionMutation.mutate(action);
  };

  const handlePetClick = () => {
    if (petActionMutation.isPending || warmMutation.isPending || hatchMutation.isPending) return;
    if (egg) {
      if (eggReady) setNaming(true);
      else if (canWarm) warmMutation.mutate();
      return;
    }
    handlePetAction("play");
  };

  if (isLoading) return <Layout><ContentSkeleton /></Layout>;
  if (error) return <Layout><ErrorState error={error} /></Layout>;

  if (!pet) {
    return (
      <Layout>
        <div className="flex items-center justify-center min-h-screen">
          <Card className="glassmorphism max-w-md">
            <CardContent className="p-8 text-center">
              <Heart className="w-16 h-16 mx-auto text-muted-foreground mb-4" />
              <h2 className="text-xl font-semibold text-foreground mb-2">No Pet Found</h2>
              <p className="text-muted-foreground">Your cosmic companion will appear here once created.</p>
            </CardContent>
          </Card>
        </div>
      </Layout>
    );
  }

  const happiness = pet.happiness ?? 50;
  const energy = pet.energy ?? 50;
  const bond = pet.bond ?? 30;
  const level = pet.level ?? 1;
  const stage = petStage(level);
  const nextStage = PET_STAGES[stage + 1];
  const shared = Boolean(pet.coCarePartner);

  return (
    <Layout>
      <div className="py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            className="text-center mb-12"
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >
            <h1 className="text-4xl font-bold text-foreground mb-4">{egg ? "Your Cosmic Egg" : "Your Cosmic Pet"}</h1>
            <p className="text-lg text-muted-foreground">
              {egg
                ? "Something small is growing in here. Keep it warm until it hatches."
                : "A Nuvari carries a tiny galaxy in its belly. Care for it, and it grows."}
            </p>
          </motion.div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <motion.div
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.6 }}
            >
              <Card className="glassmorphism" data-testid="card-pet-display">
                <CardContent className="p-3 sm:p-5">
                  <VirtualPet3D
                    key={`${pet.id}-${stage}-${shared}-${eggProgress}`}
                    id={pet.id}
                    name={pet.name}
                    stage={stage}
                    shared={shared}
                    happiness={happiness}
                    energy={energy}
                    action={petAction}
                    egg={eggProgress}
                    onPetClick={handlePetClick}
                  />

                  {egg ? (
                    <div className="mt-6 space-y-4 text-center" data-testid="egg-status">
                      <p className="text-xl font-semibold text-foreground" data-testid="text-hatches">
                        {eggReady ? "It's time! Your egg is ready to hatch." : `Hatches in ${timeLeft(hatchesAt - now)}`}
                      </p>
                      <Progress value={(eggProgress ?? 0) * 100} aria-label="How far the egg is" />
                      {eggReady ? (
                        <Button
                          onClick={() => setNaming(true)}
                          disabled={hatchMutation.isPending}
                          className="w-full bg-gradient-to-r from-primary to-accent glow-button"
                          data-testid="button-hatch"
                        >
                          <Egg className="w-5 h-5 mr-2" />
                          Hatch it
                        </Button>
                      ) : (
                        <>
                          <Button
                            onClick={() => warmMutation.mutate()}
                            disabled={!canWarm || warmMutation.isPending}
                            className="w-full bg-gradient-to-r from-primary to-accent glow-button"
                            data-testid="button-warm"
                          >
                            <Flame className="w-5 h-5 mr-2" />
                            {canWarm ? "Keep it warm" : `Still cosy for ${timeLeft(new Date(egg.canWarmAt!).getTime() - now)}`}
                          </Button>
                          <p className="text-sm text-muted-foreground">
                            An egg takes 4 days. Each time {shared ? "one of you warms it" : "you warm it"}, it hatches {WARM_HOURS} hours sooner, down to 3 days.
                          </p>
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="mt-6 space-y-4">
                      <StatBar icon={<Activity className="w-4 h-4 mr-2 text-primary" />} label="Health" value={pet.health} id="health" />
                      <StatBar icon={<Heart className="w-4 h-4 mr-2 text-accent" />} label="Happiness" value={happiness} id="happiness" />
                      <StatBar icon={<Zap className="w-4 h-4 mr-2 text-primary" />} label="Energy" value={energy} id="energy" />
                      <StatBar icon={<Users className="w-4 h-4 mr-2 text-accent" />} label="Bond" value={bond} id="bond" />
                      {pet.health < 40 && (
                        <p className="text-sm text-foreground bg-destructive/20 rounded-xl p-3" role="status">
                          {pet.name} is poorly. Feed it and let it sleep. It can't grow until it feels better.
                        </p>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            </motion.div>

            <div className="space-y-6">
              <motion.div
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.6, delay: 0.1 }}
              >
                <Card className="glassmorphism" data-testid="card-pet-info">
                  <CardHeader>
                    <CardTitle className="text-xl text-foreground flex items-center gap-2">
                      {egg ? "A mysterious egg" : pet.name}
                      {!egg && (
                        <Button variant="ghost" size="sm" className="p-2 h-auto" aria-label="Change its name"
                          onClick={() => { setPetName(pet.name); setNaming(true); }} data-testid="button-rename">
                          <Pencil className="w-4 h-4" />
                        </Button>
                      )}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <p className="text-sm text-muted-foreground">Level</p>
                        <p className="text-lg font-semibold text-foreground" data-testid="text-pet-level">{egg ? "Not yet" : level}</p>
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">Species</p>
                        <p className="text-lg font-semibold text-foreground" data-testid="text-pet-species">{pet.species}</p>
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">Age</p>
                        <p className="text-lg font-semibold text-foreground" data-testid="text-pet-age">
                          {pet.createdAt ? Math.floor((Date.now() - new Date(pet.createdAt).getTime()) / (1000 * 60 * 60 * 24)) : 0} days
                        </p>
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">Mood</p>
                        <p className="text-lg font-semibold text-foreground" data-testid="text-pet-mood">{egg ? "Sleeping" : pet.mood ?? "Neutral"}</p>
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">Colours</p>
                        <p className="text-lg font-semibold text-foreground" data-testid="text-pet-colours">{paletteFor(pet.id).name}</p>
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">Stage</p>
                        <p className="text-lg font-semibold text-foreground" data-testid="text-pet-stage">{egg ? "Egg" : PET_STAGES[stage].name}</p>
                      </div>
                    </div>
                    <p className="mt-4 text-sm text-muted-foreground">
                      {egg
                        ? "Nobody knows its name yet. You choose one when it comes out."
                        : nextStage
                        ? `At level ${nextStage.level}, ${pet.name} grows into its ${nextStage.name} form: ${nextStage.look.toLowerCase()}.`
                        : `${pet.name} is fully grown.`}
                    </p>
                  </CardContent>
                </Card>
              </motion.div>

              {!egg && <motion.div
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.6, delay: 0.2 }}
              >
                <Card className="glassmorphism" data-testid="card-care-actions">
                  <CardHeader>
                    <CardTitle className="text-lg text-foreground">Care Actions</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-2 gap-3">
                      <Button
                        onClick={() => handlePetAction("feed")}
                        disabled={petActionMutation.isPending}
                        className="p-4 bg-gradient-to-r from-primary to-accent hover:from-primary/90 hover:to-accent/90 glow-button flex-col h-auto"
                        data-testid="button-feed"
                      >
                        <Coffee className="w-6 h-6 mb-2" />
                        <span>Feed</span>
                      </Button>
                      
                      <Button
                        onClick={() => handlePetAction("play")}
                        disabled={petActionMutation.isPending}
                        variant="outline"
                        className="p-4 glassmorphism border-border hover:bg-muted/50 flex-col h-auto"
                        data-testid="button-play"
                      >
                        <Gamepad2 className="w-6 h-6 mb-2" />
                        <span>Play</span>
                      </Button>
                      
                      <Button
                        onClick={() => handlePetAction("sleep")}
                        disabled={petActionMutation.isPending}
                        variant="outline"
                        className="p-4 glassmorphism border-border hover:bg-muted/50 flex-col h-auto"
                        data-testid="button-sleep"
                      >
                        <Moon className="w-6 h-6 mb-2" />
                        <span>Sleep</span>
                      </Button>
                      
                      <Button
                        onClick={() => handlePetAction("exercise")}
                        disabled={petActionMutation.isPending}
                        variant="outline"
                        className="p-4 glassmorphism border-border hover:bg-muted/50 flex-col h-auto"
                        data-testid="button-exercise"
                      >
                        <Dumbbell className="w-6 h-6 mb-2" />
                        <span>Exercise</span>
                      </Button>
                    </div>
                    <p className="mt-4 text-sm text-muted-foreground">
                      {pet.name} gets hungry and lonely with time, so look in every day.
                      {shared && (pet.togetherBonus
                        ? " You both cared for it today, so its bond grows faster! 💜"
                        : " When you both care for it on the same day, its bond grows faster.")}
                    </p>
                  </CardContent>
                </Card>
              </motion.div>}

              <motion.div
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.6, delay: 0.3 }}
              >
                <Card className="glassmorphism" data-testid="card-co-care">
                  <CardHeader>
                    <CardTitle className="text-lg text-foreground">Co-Care Partner</CardTitle>
                  </CardHeader>
                  <CardContent>
                    {pet.coCarePartner ? (
                      <div className="co-care-info flex flex-wrap items-center gap-4">
                         <PersonAvatar person={pet.coCarePartner} className="w-12 h-12" />
                         <div>
                            <p className="text-sm text-muted-foreground">
                              You look after one pet with
                            </p>
                            <p className="font-semibold text-foreground">
                              {personName(pet.coCarePartner)}
                            </p>
                         </div>
                         <ConfirmButton
                           title="Stop sharing this pet?"
                           description={`It stays with ${pet.userId === pet.coCarePartner.id ? personName(pet.coCarePartner) : "you"}, and the other one goes back to a pet of their own.`}
                           action="Stop sharing"
                           onConfirm={() => endCoCareMutation.mutate()}
                         >
                           <Button variant="outline" size="sm" className="ml-auto" disabled={endCoCareMutation.isPending} data-testid="button-end-co-care">
                             Stop sharing
                           </Button>
                         </ConfirmButton>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        <p className="text-muted-foreground">
                          Choose one best friend. From then on you both look after this one {egg ? "egg, and the pet inside" : "pet"}.
                        </p>
                        <ChoosePartner onChosen={() => queryClient.invalidateQueries({ queryKey: ["/api/friends"] })} />
                      </div>
                    )}
                  </CardContent>
                </Card>
              </motion.div>
            </div>
          </div>
        </div>
      </div>

      <Dialog open={naming} onOpenChange={setNaming}>
        <DialogContent className="glassmorphism border-border/50" aria-describedby={undefined} data-testid="dialog-name-pet">
          <DialogHeader>
            <DialogTitle className="text-foreground">{egg ? "What will you call it?" : "A new name"}</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (egg) hatchMutation.mutate(petName.trim());
              else renameMutation.mutate(petName.trim());
            }}
          >
            <Input
              aria-label="Name of your pet"
              placeholder="Luna, Comet, Mochi..."
              value={petName}
              maxLength={20}
              onChange={(e) => setPetName(e.target.value)}
              className="bg-input border-border text-foreground"
              data-testid="input-pet-name"
            />
            <Button
              type="submit"
              disabled={!petName.trim() || hatchMutation.isPending || renameMutation.isPending}
              className="w-full bg-gradient-to-r from-primary to-accent glow-button"
              data-testid="button-save-pet-name"
            >
              {egg ? "Hatch!" : "Save"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </Layout>
  );
}
