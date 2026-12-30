import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Gamepad2, Heart, Star } from "lucide-react";
import { Link, useLocation, useParams } from "wouter";
import type { InviteView } from "@shared/schema";
import { Layout } from "@/components/Layout";
import { ContentSkeleton, ErrorState } from "@/components/PageStates";
import { PersonAvatar } from "@/components/PersonAvatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { ApiError, apiRequest } from "@/lib/queryClient";

const TOGETHER = [
  { icon: <Heart className="w-5 h-5 shrink-0 text-accent" />, text: "Raise a Nuvari together, from egg to grown-up" },
  { icon: <Star className="w-5 h-5 shrink-0 text-primary" />, text: "Keep your memories as stars in a 3D universe" },
  { icon: <Gamepad2 className="w-5 h-5 shrink-0 text-accent" />, text: "Play 13 games for two, wherever you both are" },
];

const MAIN = "w-full bg-gradient-to-r from-primary to-accent glow-button";

/** Where someone lands who got an invitation link. */
export default function Invite() {
  const { code = "" } = useParams<{ code: string }>();
  const { user, isLoading: userLoading } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [, navigate] = useLocation();

  const { data: invite, error, isLoading } = useQuery<InviteView>({
    // Logging in changes what the answer says about the two.
    queryKey: ["/api/invites", code, `?for=${user?.id ?? ""}`],
    queryFn: async () => (await apiRequest("GET", `/api/invites/${encodeURIComponent(code)}`)).json(),
    enabled: !userLoading,
    staleTime: Infinity,
  });

  const acceptMutation = useMutation({
    mutationFn: () => apiRequest("POST", `/api/invites/${encodeURIComponent(code)}/accept`),
    onSuccess: () => {
      for (const key of ["/api/friends", "/api/dashboard", "/api/pet/partners"]) queryClient.invalidateQueries({ queryKey: [key] });
      toast({ title: `You and ${invite?.name} are friends now! 💜`, description: "Say hello, or start a game." });
      navigate("/friends");
    },
    onError: (acceptError: Error) => toast({ title: "That didn't work", description: acceptError.message, variant: "destructive" }),
  });

  if (isLoading || userLoading) return <Layout><ContentSkeleton /></Layout>;
  const used = error instanceof ApiError && error.status === 404;
  if (error && !used) return <Layout><ErrorState error={error} /></Layout>;

  const account = `/auth?tab=register&invite=${encodeURIComponent(code)}`;
  const login = `/auth?tab=login&invite=${encodeURIComponent(code)}`;

  return (
    <Layout>
      <div className="min-h-[80vh] flex items-center justify-center px-4 py-12">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }} className="w-full max-w-md">
          <Card className="glassmorphism text-center" data-testid="card-invite">
            <CardContent className="p-8 space-y-6">
              {!invite ? (
                <>
                  <p className="text-5xl">🌠</p>
                  <h1 className="text-2xl font-bold text-foreground">This invitation has flown away</h1>
                  <p className="text-muted-foreground">Each link works for one person, for 14 days. Ask your friend for a new one.</p>
                  <Button asChild className={MAIN}><Link href={user ? "/" : "/try"}>{user ? "To my universe" : "Look around Glimmer"}</Link></Button>
                </>
              ) : (
                <>
                  <div className="flex justify-center">
                    <PersonAvatar
                      person={{ id: "inviter", username: invite.name, displayName: invite.name, avatar: invite.avatar }}
                      className="w-20 h-20 text-3xl"
                    />
                  </div>
                  <h1 className="text-2xl font-bold text-foreground break-words" data-testid="text-invite">
                    {invite.mine ? "This is your own invitation"
                      : invite.friends ? `You and ${invite.name} are friends already`
                      : `${invite.name} invites you to Glimmer`}
                  </h1>
                  {invite.mine || invite.friends ? (
                    <>
                      {invite.mine && <p className="text-muted-foreground">Send the link to the person you'd like to share Glimmer with.</p>}
                      <Button asChild className={MAIN}><Link href="/friends">To my friends</Link></Button>
                    </>
                  ) : (
                    <>
                      <ul className="space-y-3 text-left text-muted-foreground">
                        {TOGETHER.map(({ icon, text }) => <li key={text} className="flex items-center gap-3">{icon}{text}</li>)}
                      </ul>
                      {user ? (
                        <Button className={MAIN} disabled={acceptMutation.isPending} onClick={() => acceptMutation.mutate()} data-testid="button-accept-invite">
                          {acceptMutation.isPending ? "Connecting..." : `Become friends with ${invite.name}`}
                        </Button>
                      ) : (
                        <div className="space-y-2">
                          <Button asChild className={MAIN} data-testid="button-invite-join"><Link href={account}>Create a free account</Link></Button>
                          <Button asChild variant="ghost" className="w-full text-muted-foreground"><Link href={login}>I have an account</Link></Button>
                          <Button asChild variant="ghost" className="w-full text-muted-foreground"><Link href="/try">Look around first</Link></Button>
                        </div>
                      )}
                    </>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </motion.div>
      </div>
    </Layout>
  );
}
