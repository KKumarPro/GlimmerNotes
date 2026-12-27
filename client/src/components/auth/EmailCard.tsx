import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { BadgeCheck, Mail } from "lucide-react";
import type { PublicUser } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient, USER_KEY } from "@/lib/queryClient";
import { CodeInput } from "./CodeInput";
import { PasswordInput } from "./PasswordInput";

/** Confirms or changes the email address of an account. */
export function EmailCard({ user }: { user: PublicUser }) {
  const { toast } = useToast();
  const [email, setEmail] = useState(user.email);
  const [password, setPassword] = useState("");
  const [sent, setSent] = useState<{ id: string; email: string } | null>(null);
  const [code, setCode] = useState("");
  const confirmed = user.emailVerifiedAt !== null;
  const same = email.trim().toLowerCase() === user.email.toLowerCase();
  const onError = (error: Error) => toast({ title: "That didn't work", description: error.message, variant: "destructive" });

  const sendMutation = useMutation({
    mutationFn: async (): Promise<{ id: string; email: string }> => (await apiRequest("POST", "/api/account/email", { email, password })).json(),
    onSuccess: setSent,
    onError,
  });
  const verifyMutation = useMutation({
    mutationFn: async (): Promise<PublicUser> => (await apiRequest("POST", "/api/account/email/verify", { id: sent!.id, code })).json(),
    onSuccess: (updated) => {
      queryClient.setQueryData(USER_KEY, updated);
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      setSent(null);
      setPassword("");
      setCode("");
      toast({ title: "Your email is confirmed ✅" });
    },
    onError: (error: Error) => { setCode(""); onError(error); },
  });

  return (
    <Card className="glassmorphism" id="email" data-testid="card-email">
      <CardHeader>
        <CardTitle className="flex items-center text-foreground">
          <Mail className="w-5 h-5 mr-2 text-primary" />Email
          {confirmed && <span className="ml-3 text-xs font-normal text-green-400 flex items-center gap-1" data-testid="email-confirmed"><BadgeCheck className="w-4 h-4" />Confirmed</span>}
        </CardTitle>
        <CardDescription>
          {confirmed
            ? "We use it to help you back in when you forget your password."
            : "Not confirmed yet. Confirm it, or you can't reset a forgotten password."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {sent ? (
          <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); verifyMutation.mutate(); }}>
            <CodeInput email={sent.email} value={code} onChange={setCode} onResend={() => sendMutation.mutateAsync()} />
            <div className="flex justify-center gap-3">
              <Button type="submit" disabled={code.length < 6 || verifyMutation.isPending} data-testid="button-confirm-email">Confirm</Button>
              <Button type="button" variant="ghost" onClick={() => { setSent(null); setCode(""); }}>Cancel</Button>
            </div>
          </form>
        ) : (
          <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); sendMutation.mutate(); }}>
            <Input type="email" aria-label="Email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} data-testid="input-account-email" />
            {!(same && confirmed) && (
              <>
                <div className="space-y-2">
                  <Label htmlFor="email-password">Your password</Label>
                  <PasswordInput id="email-password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} data-testid="input-email-password" />
                </div>
                <Button type="submit" disabled={sendMutation.isPending || !password} data-testid="button-send-email-code">
                  {sendMutation.isPending ? "Sending..." : "Send me a code"}
                </Button>
              </>
            )}
          </form>
        )}
      </CardContent>
    </Card>
  );
}
