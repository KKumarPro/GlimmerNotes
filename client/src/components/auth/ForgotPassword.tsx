import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { passwordProblem } from "@shared/passwords";
import type { PublicUser } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { CodeInput } from "./CodeInput";
import { PasswordInput } from "./PasswordInput";
import { PasswordRules } from "./PasswordRules";

/** Asks for the email address, then for the code from the email and a new password. */
export function ForgotPassword({ onBack }: { onBack: () => void }) {
  const { setUser } = useAuth();
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState<{ id: string; email: string } | null>(null);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const onError = (error: Error) => toast({ title: "That didn't work", description: error.message, variant: "destructive" });

  const sendMutation = useMutation({
    mutationFn: async (): Promise<{ id: string; email: string }> => (await apiRequest("POST", "/api/password/forgot", { email })).json(),
    onSuccess: setSent,
    onError,
  });
  const resetMutation = useMutation({
    mutationFn: async (): Promise<PublicUser> =>
      (await apiRequest("POST", "/api/password/reset", { id: sent!.id, code, password })).json(),
    onSuccess: (user) => {
      setUser(user);
      toast({ title: "Your new password works", description: "All your other devices have been logged out." });
    },
    onError,
  });

  const back = (
    <Button type="button" variant="ghost" className="w-full text-muted-foreground" onClick={onBack} data-testid="button-back">
      Back to login
    </Button>
  );

  if (!sent) {
    return (
      <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); sendMutation.mutate(); }} data-testid="forgot-form">
        <h2 className="text-lg font-semibold text-center text-foreground">Forgot your password?</h2>
        <p className="text-sm text-center text-muted-foreground">Enter the email of your account, and we'll send you a code to choose a new one.</p>
        <div className="space-y-2">
          <Label htmlFor="forgot-email">Email</Label>
          <Input id="forgot-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)}
            placeholder="Enter your email" className="bg-input border-border text-foreground" data-testid="input-forgot-email" />
        </div>
        <Button type="submit" className="w-full bg-gradient-to-r from-primary to-accent glow-button" disabled={!email.trim() || sendMutation.isPending} data-testid="button-send-code">
          {sendMutation.isPending ? "Sending..." : "Send me a code"}
        </Button>
        {back}
      </form>
    );
  }

  return (
    <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); resetMutation.mutate(); }} data-testid="reset-form">
      <h2 className="text-lg font-semibold text-center text-foreground">Choose a new password</h2>
      <CodeInput discreet email={sent.email} value={code} onChange={setCode} onResend={() => sendMutation.mutateAsync()} />
      {/* Lets password managers save the new password for the right account. */}
      <input type="text" name="username" autoComplete="username" value={sent.email} readOnly hidden />
      <div className="space-y-2">
        <Label htmlFor="reset-password">New password</Label>
        <PasswordInput id="reset-password" autoComplete="new-password" required maxLength={200} value={password}
          onChange={(e) => setPassword(e.target.value)} placeholder="Create a strong password" data-testid="input-reset-password" />
        <PasswordRules password={password} />
      </div>
      <Button type="submit" className="w-full bg-gradient-to-r from-primary to-accent glow-button"
        disabled={code.length < 6 || passwordProblem(password) !== null || resetMutation.isPending} data-testid="button-reset">
        {resetMutation.isPending ? "Saving..." : "Save and log in"}
      </Button>
      {back}
    </form>
  );
}
