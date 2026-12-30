import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Layout } from "@/components/Layout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ConfirmButton } from "@/components/ConfirmButton";
import { ContentSkeleton, ErrorState } from "@/components/PageStates";
import { PersonAvatar, personName } from "@/components/PersonAvatar";
import { Link } from "wouter";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Users, UserPlus, UserMinus, MessageCircle, Gamepad2, Check, X, Zap } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import type { FriendWithDetails, PetWithPartner } from "@shared/schema";
import { FriendshipScore } from "@/components/FriendshipScore";
import { InviteLink } from "@/components/InviteLink";


export default function Friends() {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [addFriendDialogOpen, setAddFriendDialogOpen] = useState(false);
  const [friendUsername, setFriendUsername] = useState("");

  const { data: friends = [], isLoading, error } = useQuery<FriendWithDetails[]>({
    queryKey: ["/api/friends"],
  });

  const { data: pet } = useQuery<PetWithPartner | null>({ queryKey: ["/api/pet"] });

  const addFriendMutation = useMutation({
    mutationFn: async (username: string) => {
      const response = await apiRequest("POST", "/api/friends", { username });
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/friends"] });
      setAddFriendDialogOpen(false);
      setFriendUsername("");
      toast({
        title: "Friend Request Sent",
        description: "Your friend request has been sent!",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Request not sent",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const updateFriendshipMutation = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "accept" | "remove" }) =>
      action === "accept"
        ? apiRequest("PATCH", `/api/friends/${id}`, { status: "accepted" })
        : apiRequest("DELETE", `/api/friends/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/friends"] });
      queryClient.invalidateQueries({ queryKey: ["/api/friends/conversations"] });
      queryClient.invalidateQueries({ queryKey: ["/api/pet"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
    },
    onError: (error: Error) => {
      toast({
        title: "That didn't work",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const handleAddFriend = (event: React.FormEvent) => {
    event.preventDefault();
    if (friendUsername.trim()) {
      addFriendMutation.mutate(friendUsername.trim());
    }
  };

  const handleFriendshipAction = (id: string, action: "accept" | "remove") => {
    updateFriendshipMutation.mutate({ id, action });
  };

  const acceptedFriends = friends.filter(f => f.status === "accepted");
  const bestStreak = Math.max(...acceptedFriends.map((f) => f.streakCount ?? 0), 0);
  const pending = friends.filter(f => f.status === "pending");
  const pendingRequests = pending.filter(f => f.friendId === user?.id);
  const sentRequests = pending.filter(f => f.userId === user?.id);

  if (isLoading) return <Layout><ContentSkeleton /></Layout>;
  if (error) return <Layout><ErrorState error={error} /></Layout>;

  return (
    <Layout>
      <div className="py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Header */}
          <motion.div
            className="text-center mb-12"
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >
            <h1 className="text-4xl font-bold text-foreground mb-4">Cosmic Connections</h1>
            <p className="text-lg text-muted-foreground">Your constellation of friendships</p>
          </motion.div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Friends List */}
            <div className="lg:col-span-2">
              <motion.div
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.6 }}
              >
                <Card className="glassmorphism" data-testid="card-friends-list">
                  <CardHeader>
                    <div className="flex justify-between items-center">
                      <CardTitle className="text-xl text-foreground">Friends</CardTitle>
                      <Dialog open={addFriendDialogOpen} onOpenChange={setAddFriendDialogOpen}>
                        <DialogTrigger asChild>
                          <Button 
                            className="bg-gradient-to-r from-primary to-accent hover:from-primary/90 hover:to-accent/90 glow-button"
                            data-testid="button-add-friend"
                          >
                            <UserPlus className="w-4 h-4 mr-2" />
                            Add Friend
                          </Button>
                        </DialogTrigger>
                        <DialogContent className="glassmorphism border-border/50" aria-describedby={undefined} data-testid="dialog-add-friend">
                          <DialogHeader>
                            <DialogTitle className="text-foreground">Add New Friend</DialogTitle>
                          </DialogHeader>
                          <form onSubmit={handleAddFriend} className="space-y-4">
                            <Input
                              aria-label="Friend's username"
                              placeholder="Enter friend's username..."
                              value={friendUsername}
                              onChange={(e) => setFriendUsername(e.target.value)}
                              className="bg-input border-border text-foreground"
                              data-testid="input-friend-username"
                            />
                            <Button
                              type="submit"
                              disabled={addFriendMutation.isPending || !friendUsername.trim()}
                              className="w-full bg-gradient-to-r from-primary to-accent hover:from-primary/90 hover:to-accent/90"
                              data-testid="button-send-request"
                            >
                              {addFriendMutation.isPending ? "Sending..." : "Send Friend Request"}
                            </Button>
                          </form>
                          <p className="text-center text-sm text-muted-foreground">Not on Glimmer yet?</p>
                          <InviteLink />
                        </DialogContent>
                      </Dialog>
                    </div>
                  </CardHeader>
                  <CardContent>
                    {acceptedFriends.length === 0 ? (
                      <div className="text-center py-8">
                        <Users className="w-16 h-16 mx-auto text-muted-foreground mb-4" />
                        <p className="text-muted-foreground mb-4">No friends yet. Glimmer is made for two, so bring someone!</p>
                        <div className="max-w-sm mx-auto"><InviteLink /></div>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {acceptedFriends.map((friendship, index) => (
                          <motion.div
                            key={friendship.id}
                            className="flex items-center justify-between p-4 bg-muted/30 rounded-xl"
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.4, delay: index * 0.1 }}
                            data-testid={`friend-item-${index}`}
                          >
                            <div className="flex items-center space-x-4">
                              <PersonAvatar person={friendship.friend} online={friendship.online} className="w-12 h-12" />
                              <div className="space-y-1 sm:w-56">
                                <p className="text-foreground font-medium" data-testid={`friend-name-${index}`}>
                                  {personName(friendship.friend)}
                                  {pet?.coCarePartner?.id === friendship.friend.id && <span title="Your co-care partner"> 💜</span>}
                                </p>
                                <p className="text-sm text-muted-foreground flex items-center">
                                  <Zap className="w-3 h-3 mr-1" />
                                  {friendship.streakCount} day streak
                                </p>
                                <FriendshipScore points={friendship.points} />
                              </div>
                            </div>
                            <div className="flex items-center space-x-2">
                              <Button asChild size="sm" variant="ghost" className="p-2 hover:bg-muted/50" data-testid={`button-chat-${index}`}>
                                <Link href={`/chat/${friendship.friend.id}`} aria-label={`Chat with ${personName(friendship.friend)}`}>
                                  <MessageCircle className="w-4 h-4" />
                                </Link>
                              </Button>
                              <Button asChild size="sm" variant="ghost" className="p-2 hover:bg-muted/50" data-testid={`button-games-${index}`}>
                                <Link href={`/games?friend=${friendship.friend.id}`} aria-label={`Play with ${personName(friendship.friend)}`}>
                                  <Gamepad2 className="w-4 h-4" />
                                </Link>
                              </Button>
                              <ConfirmButton
                                title={`Remove ${personName(friendship.friend)}?`}
                                description="Your streak ends, and you stop sharing a pet if you share one."
                                action="Remove friend"
                                onConfirm={() => handleFriendshipAction(friendship.id, "remove")}
                              >
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="p-2 hover:bg-muted/50"
                                  aria-label={`Remove ${personName(friendship.friend)}`}
                                  data-testid={`button-remove-${index}`}
                                >
                                  <UserMinus className="w-4 h-4" />
                                </Button>
                              </ConfirmButton>
                            </div>
                          </motion.div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </motion.div>
            </div>

            {/* Sidebar */}
            <div className="space-y-6">
              {/* Friendship Stats */}
              <motion.div
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.6, delay: 0.1 }}
              >
                <Card className="glassmorphism" data-testid="card-friendship-stats">
                  <CardHeader>
                    <CardTitle className="text-lg text-foreground">Friendship Stats</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-4">
                      <div className="flex justify-between items-center">
                        <span className="text-muted-foreground">Total Friends</span>
                        <span className="text-foreground font-semibold" data-testid="text-total-friends">
                          {acceptedFriends.length}
                        </span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-muted-foreground">Active Streaks</span>
                        <span className="text-foreground font-semibold" data-testid="text-active-streaks">
                          {acceptedFriends.filter((f) => (f.streakCount ?? 0) > 0).length}
                        </span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-muted-foreground">Best Streak</span>
                        <span className="text-foreground font-semibold" data-testid="text-longest-streak">
                          {bestStreak} {bestStreak === 1 ? "day" : "days"}
                        </span>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>

              {/* Friend Requests */}
              <motion.div
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.6, delay: 0.2 }}
              >
                <Card className="glassmorphism" data-testid="card-friend-requests">
                  <CardHeader>
                    <CardTitle className="text-lg text-foreground">Friend Requests</CardTitle>
                  </CardHeader>
                  <CardContent>
                    {pendingRequests.length === 0 ? (
                      <p className="text-muted-foreground text-center py-4">No pending requests</p>
                    ) : (
                      <div className="space-y-3">
                        {pendingRequests.map((request, index) => (
                          <div 
                            key={request.id} 
                            className="flex items-center justify-between"
                            data-testid={`request-item-${index}`}
                          >
                            <div className="flex items-center space-x-3">
                              <PersonAvatar person={request.friend} className="w-8 h-8 text-sm" />
                              <span className="text-foreground text-sm" data-testid={`request-name-${index}`}>
                                {personName(request.friend)}
                              </span>
                            </div>
                            <div className="flex space-x-2">
                              <Button
                                size="sm"
                                variant="ghost"
                                className="p-1 text-primary hover:text-primary/80"
                                onClick={() => handleFriendshipAction(request.id, "accept")}
                                aria-label="Accept"
                                data-testid={`button-accept-${index}`}
                              >
                                <Check className="w-4 h-4" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="p-1 text-destructive hover:text-destructive/80"
                                onClick={() => handleFriendshipAction(request.id, "remove")}
                                aria-label="Decline"
                                data-testid={`button-reject-${index}`}
                              >
                                <X className="w-4 h-4" />
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    {sentRequests.length > 0 && (
                      <div className="mt-4 pt-4 border-t border-border/50 space-y-2" data-testid="sent-requests">
                        <p className="text-xs text-muted-foreground">Sent, waiting for an answer</p>
                        {sentRequests.map((request) => (
                          <div key={request.id} className="flex items-center justify-between text-sm text-foreground">
                            {personName(request.friend)}
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-muted-foreground"
                              onClick={() => handleFriendshipAction(request.id, "remove")}
                            >
                              Cancel
                            </Button>
                          </div>
                        ))}
                      </div>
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
