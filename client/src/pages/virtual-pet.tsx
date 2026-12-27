import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Layout } from "@/components/Layout";
import { VirtualPet3D } from "@/components/VirtualPet3D";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Heart, Zap, Users, Coffee, Gamepad2, Moon, Dumbbell, UserPlus } from "lucide-react";
import { ContentSkeleton, ErrorState } from "@/components/PageStates";
import { PET_STAGES, petStage } from "@shared/pets";
import type { PetWithPartner } from "@shared/schema";
import type { PetAction } from "@/components/pet/nuvari";
import { paletteFor } from "@/components/pet/palettes";
import Snowfall from "react-snowfall";

export default function VirtualPet() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [inviteDialogOpen, setInviteDialogOpen] = useState(false);
  const [friendUsername, setFriendUsername] = useState("");

  /** The care the pet is acting out right now. */
  const [petAction, setPetAction] = useState<{ type: PetAction } | null>(null);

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

  const inviteFriendMutation = useMutation({
    mutationFn: async (username: string) => {
      const response = await apiRequest("POST", "/api/pet/co-care", { username });
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/pet"] });
      setInviteDialogOpen(false);
      setFriendUsername("");
      toast({
        title: "Pet shared",
        description: "You now look after your pet together!",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Couldn't share your pet",
        description: error.message,
        variant: "destructive",
      });
    },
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

  const handlePetAction = (action: PetAction) => {
    petActionMutation.mutate(action);
  };

  const handlePetClick = () => {
    if (petActionMutation.isPending) return;
    handlePetAction("play");
  };

  const handleInviteFriend = () => {
    if (friendUsername.trim()) {
      inviteFriendMutation.mutate(friendUsername.trim());
    }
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
        <Snowfall color="#82C3D9"/>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            className="text-center mb-12"
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >
            <h1 className="text-4xl font-bold text-foreground mb-4">Your Cosmic Pet</h1>
            <p className="text-lg text-muted-foreground">A Nuvari carries a tiny galaxy in its belly. Care for it, and it grows.</p>
          </motion.div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <motion.div
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.6 }}
            >
              <Card className="glassmorphism" data-testid="card-pet-display">
                <CardContent className="p-4 sm:p-8">
                  <VirtualPet3D
                    key={`${pet.id}-${stage}-${shared}`}
                    id={pet.id}
                    name={pet.name}
                    stage={stage}
                    shared={shared}
                    happiness={happiness}
                    energy={energy}
                    action={petAction}
                    onPetClick={handlePetClick}
                  />

                  <div className="mt-6 space-y-4">
                    <div className="flex justify-between items-center">
                      <span className="text-foreground font-medium flex items-center">
                        <Heart className="w-4 h-4 mr-2 text-primary" />
                        Happiness
                      </span>
                      <div className="flex items-center space-x-2">
                        <Progress value={happiness} className="w-24 sm:w-32" data-testid="progress-happiness" />
                        <span className="w-10 text-right text-sm text-muted-foreground">{happiness}%</span>
                      </div>
                    </div>
                    
                    <div className="flex justify-between items-center">
                      <span className="text-foreground font-medium flex items-center">
                        <Zap className="w-4 h-4 mr-2 text-accent" />
                        Energy
                      </span>
                      <div className="flex items-center space-x-2">
                        <Progress value={energy} className="w-24 sm:w-32" data-testid="progress-energy" />
                        <span className="w-10 text-right text-sm text-muted-foreground">{energy}%</span>
                      </div>
                    </div>
                    
                    <div className="flex justify-between items-center">
                      <span className="text-foreground font-medium flex items-center">
                        <Users className="w-4 h-4 mr-2 text-primary" />
                        Bond
                      </span>
                      <div className="flex items-center space-x-2">
                        <Progress value={bond} className="w-24 sm:w-32" data-testid="progress-bond" />
                        <span className="w-10 text-right text-sm text-muted-foreground">{bond}%</span>
                      </div>
                    </div>
                  </div>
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
                    <CardTitle className="text-xl text-foreground">{pet.name}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <p className="text-sm text-muted-foreground">Level</p>
                        <p className="text-lg font-semibold text-foreground" data-testid="text-pet-level">{level}</p>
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
                        <p className="text-lg font-semibold text-foreground" data-testid="text-pet-mood">{pet.mood ?? "Neutral"}</p>
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">Colours</p>
                        <p className="text-lg font-semibold text-foreground" data-testid="text-pet-colours">{paletteFor(pet.id).name}</p>
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">Stage</p>
                        <p className="text-lg font-semibold text-foreground" data-testid="text-pet-stage">{PET_STAGES[stage].name}</p>
                      </div>
                    </div>
                    <p className="mt-4 text-sm text-muted-foreground">
                      {nextStage
                        ? `At level ${nextStage.level}, ${pet.name} grows into its ${nextStage.name} form: ${nextStage.look.toLowerCase()}.`
                        : `${pet.name} is fully grown.`}
                    </p>
                  </CardContent>
                </Card>
              </motion.div>

              <motion.div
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
                  </CardContent>
                </Card>
              </motion.div>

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
                         <div className="w-12 h-12 rounded-full bg-gradient-to-r from-accent to-primary flex items-center justify-center">
                            <Users className="w-6 h-6 text-white" />
                         </div>
                         <div>
                            <p className="text-sm text-muted-foreground">
                              Co-Care Partner:
                            </p>
                            <p className="font-semibold text-foreground">
                              {pet.coCarePartner.displayName || pet.coCarePartner.username}
                            </p>
                         </div>
                         <Button
                           variant="outline"
                           size="sm"
                           className="ml-auto"
                           disabled={endCoCareMutation.isPending}
                           onClick={() => endCoCareMutation.mutate()}
                           data-testid="button-end-co-care"
                         >
                           Stop sharing
                         </Button>
                      </div>
                    ) : (
                      <div className="co-care-add text-center">
                        <Users className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
                        <p className="text-muted-foreground mb-4">No co-care partner yet</p>
                      </div>
                    )}
                    
                    {!pet.coCarePartner && (
                      <Dialog open={inviteDialogOpen} onOpenChange={setInviteDialogOpen}>
                        <DialogTrigger asChild>
                          <Button 
                            className="w-full mt-4 bg-gradient-to-r from-primary to-accent hover:from-primary/90 hover:to-accent/90 glow-button"
                            data-testid="button-invite-partner"
                          >
                            <UserPlus className="w-4 h-4 mr-2" />
                            Invite Co-Care Partner
                          </Button>
                        </DialogTrigger>
                        <DialogContent className="glassmorphism border-border/50" aria-describedby={undefined} data-testid="dialog-invite-partner">
                          <DialogHeader>
                            <DialogTitle className="text-foreground">Invite Co-Care Partner</DialogTitle>
                          </DialogHeader>
                          <div className="space-y-4">
                            <Input
                              aria-label="Friend's username"
                              placeholder="Enter friend's username..."
                              value={friendUsername}
                              onChange={(e) => setFriendUsername(e.target.value)}
                              className="bg-input border-border text-foreground"
                              data-testid="input-friend-username"
                            />
                            <Button
                              onClick={handleInviteFriend}
                              disabled={inviteFriendMutation.isPending || !friendUsername.trim()}
                              className="w-full bg-gradient-to-r from-primary to-accent hover:from-primary/90 hover:to-accent/90"
                              data-testid="button-send-invite"
                            >
                              {inviteFriendMutation.isPending ? "Sharing..." : "Share My Pet"}
                            </Button>
                          </div>
                        </DialogContent>
                      </Dialog>
                    )}
                  </CardContent>
                </Card>
              </motion.div>
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}
