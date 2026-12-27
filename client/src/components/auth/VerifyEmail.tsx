import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import type { PublicUser } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { CodeInput } from "./CodeInput";

/** The last step of signing up: the code proves that the email address is real. */
export function VerifyEmail({ id, email, onBack }: { id: string; email: string; onBack: () => void }) {
  const { setUser } = useAuth();
  const { toast } = useToast();
  const [code, setCode] = useState("");
  const onError = (error: Error) => {
    setCode("");
    toast({ title: "That didn't work", description: error.message, variant: "destructive" });
  };
  const verifyMutation = useMutation({
    mutationFn: async (): Promise<PublicUser> => (await apiRequest("POST", "/api/register/verify", { id, code })).json(),
    onSuccess: (user) => {
      setUser(user);
      toast({ title: "Welcome to Glimmer! ✨", description: "Your account is ready, and an egg is waiting for you." });
    },
    onError,
  });
  const resendMutation = useMutation({
    mutationFn: () => apiRequest("POST", "/api/register/resend", { id }),
    onSuccess: () => toast({ title: "A new code is on its way" }),
    onError,
  });

  return (
    <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); verifyMutation.mutate(); }} data-testid="verify-form">
      <h2 className="text-lg font-semibold text-center text-foreground">Check your email</h2>
      <CodeInput email={email} value={code} onChange={setCode} onResend={() => resendMutation.mutateAsync()} />
      <Button type="submit" className="w-full bg-gradient-to-r from-primary to-accent glow-button" disabled={code.length < 6 || verifyMutation.isPending} data-testid="button-verify">
        {verifyMutation.isPending ? "Checking..." : "Create my account"}
      </Button>
      <Button type="button" variant="ghost" className="w-full text-muted-foreground" onClick={onBack} data-testid="button-back">
        Change my details
      </Button>
    </form>
  );
}
