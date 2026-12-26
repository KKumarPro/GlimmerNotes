import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { Download, KeyRound, Loader2, Trash2, UserRound } from "lucide-react";
import { Layout } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConfirmButton } from "@/components/ConfirmButton";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient, USER_KEY } from "@/lib/queryClient";

export default function Account() {
  const { user, setUser } = useAuth();
  const { toast } = useToast();
  const [displayName, setDisplayName] = useState(user?.displayName ?? "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [deletePassword, setDeletePassword] = useState("");

  const onError = (error: Error) =>
    toast({ title: "That didn't work", description: error.message, variant: "destructive" });

  const nameMutation = useMutation({
    mutationFn: async () => (await apiRequest("PATCH", "/api/account", { displayName })).json(),
    onSuccess: (updated) => {
      queryClient.setQueryData(USER_KEY, updated);
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      toast({ title: "Name saved" });
    },
    onError,
  });

  const passwordMutation = useMutation({
    mutationFn: () => apiRequest("POST", "/api/account/password", { currentPassword, newPassword }),
    onSuccess: () => {
      setCurrentPassword("");
      setNewPassword("");
      toast({ title: "Password changed", description: "Your other devices have been logged out." });
    },
    onError,
  });

  const exportMutation = useMutation({
    mutationFn: async () => (await apiRequest("GET", "/api/account/export")).blob(),
    onSuccess: (blob) => {
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "glimmer-data.json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    onError,
  });

  const deleteMutation = useMutation({
    mutationFn: () => apiRequest("DELETE", "/api/account", { password: deletePassword }),
    onSuccess: () => {
      setUser(null);
      toast({ title: "Account deleted", description: "Everything you saved in Glimmer is gone. Take care!" });
    },
    onError,
  });

  const submit = (mutation: { mutate: () => void }) => (event: FormEvent) => {
    event.preventDefault();
    mutation.mutate();
  };

  return (
    <Layout>
      <div className="py-12 max-w-2xl mx-auto px-4 sm:px-6 space-y-6">
        <div className="text-center mb-10">
          <h1 className="text-4xl font-bold text-foreground mb-4">Your Account</h1>
          <p className="text-muted-foreground break-words">@{user?.username} · {user?.email}</p>
        </div>

        <Card className="glassmorphism">
          <CardHeader>
            <CardTitle className="flex items-center text-foreground"><UserRound className="w-5 h-5 mr-2 text-primary" />Display name</CardTitle>
            <CardDescription>This is the name your friends see.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit(nameMutation)} className="flex gap-3">
              <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={50} required
                aria-label="Display name" autoComplete="nickname" data-testid="input-display-name" />
              <Button type="submit" disabled={nameMutation.isPending || !displayName.trim() || displayName.trim() === user?.displayName} data-testid="button-save-name">
                Save
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="glassmorphism">
          <CardHeader>
            <CardTitle className="flex items-center text-foreground"><KeyRound className="w-5 h-5 mr-2 text-accent" />Password</CardTitle>
            <CardDescription>Changing it logs out your other devices.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit(passwordMutation)} className="space-y-4">
              {/* Lets password managers save the new password for the right account. */}
              <input type="text" name="username" autoComplete="username" value={user?.username ?? ""} readOnly hidden />
              <div className="space-y-2">
                <Label htmlFor="current-password">Current password</Label>
                <Input id="current-password" type="password" autoComplete="current-password" required
                  value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} data-testid="input-current-password" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="new-password">New password, at least 8 characters</Label>
                <Input id="new-password" type="password" autoComplete="new-password" required minLength={8} maxLength={200}
                  value={newPassword} onChange={(e) => setNewPassword(e.target.value)} data-testid="input-new-password" />
              </div>
              <Button type="submit" disabled={passwordMutation.isPending} data-testid="button-change-password">
                {passwordMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                Change password
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="glassmorphism">
          <CardHeader>
            <CardTitle className="flex items-center text-foreground"><Download className="w-5 h-5 mr-2 text-primary" />Your data</CardTitle>
            <CardDescription>A JSON file with your profile, memories, friends, pet, games and current messages.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" onClick={() => exportMutation.mutate()} disabled={exportMutation.isPending} data-testid="button-export">
              {exportMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Download my data
            </Button>
          </CardContent>
        </Card>

        <Card className="glassmorphism border-destructive/50">
          <CardHeader>
            <CardTitle className="flex items-center text-foreground"><Trash2 className="w-5 h-5 mr-2 text-destructive" />Delete account</CardTitle>
            <CardDescription>
              Deletes your memories, pet, friendships, messages and games for good.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="delete-password">Your password</Label>
              <Input id="delete-password" type="password" autoComplete="current-password"
                value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} data-testid="input-delete-password" />
            </div>
            <ConfirmButton
              title="Delete your account?"
              description="Everything you saved in Glimmer will be deleted. This can't be undone."
              action="Delete everything"
              onConfirm={() => deleteMutation.mutate()}
            >
              <Button variant="destructive" disabled={!deletePassword || deleteMutation.isPending} data-testid="button-delete-account">
                Delete my account
              </Button>
            </ConfirmButton>
          </CardContent>
        </Card>
      </div>
    </Layout>
  );
}
