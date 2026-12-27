import { useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { Camera, Download, Gauge, ImagePlus, KeyRound, Loader2, Trash2, UserRound } from "lucide-react";
import { AVATARS } from "@shared/avatars";
import { passwordProblem } from "@shared/passwords";
import { EmailCard } from "@/components/auth/EmailCard";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { PasswordRules } from "@/components/auth/PasswordRules";
import { Layout } from "@/components/Layout";
import { PersonAvatar } from "@/components/PersonAvatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmButton } from "@/components/ConfirmButton";
import { graphicsChoice, onGraphicsChoice, QUALITIES, setGraphicsChoice, type GraphicsChoice } from "@/graphics/quality";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { squarePhoto } from "@/lib/photos";
import { apiRequest, queryClient, USER_KEY } from "@/lib/queryClient";
import { cn } from "@/lib/utils";

export default function Account() {
  const { user, setUser } = useAuth();
  const { toast } = useToast();
  const [displayName, setDisplayName] = useState(user?.displayName ?? "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const graphics = useSyncExternalStore(onGraphicsChoice, graphicsChoice);

  const about = user ? [user.username, user.email.split("@")[0], user.displayName ?? ""] : [];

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

  const photoInput = useRef<HTMLInputElement>(null);
  /** A photo, the number of a ready-made picture, or nothing for the first letter. */
  const avatarMutation = useMutation({
    mutationFn: async (picture: { photo?: File; preset?: number }) => {
      const body = picture.photo
        ? {
            photo: await squarePhoto(picture.photo).catch(() => {
              throw new Error("Can't read that photo. Please choose a JPEG, PNG or WebP picture.");
            }),
          }
        : { preset: picture.preset };
      return (await apiRequest("PUT", "/api/account/avatar", body)).json();
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(USER_KEY, updated);
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["/api/memories"] });
      toast({ title: "Looking good! ✨", description: "Your friends see your new picture too." });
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

        {user && <Card className="glassmorphism" data-testid="card-avatar">
          <CardHeader>
            <CardTitle className="flex items-center text-foreground"><Camera className="w-5 h-5 mr-2 text-accent" />Profile picture</CardTitle>
            <CardDescription>Use a photo of yours, or choose one of these.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col sm:flex-row items-center gap-6">
            <div className="flex flex-col items-center gap-3">
              <PersonAvatar person={user} className="w-24 h-24 text-4xl" />
              <input
                ref={photoInput}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(event) => {
                  const photo = event.target.files?.[0];
                  event.target.value = ""; // so the same file can be chosen again
                  if (photo) avatarMutation.mutate({ photo });
                }}
                data-testid="input-avatar-photo"
              />
              <Button size="sm" onClick={() => photoInput.current?.click()} disabled={avatarMutation.isPending} data-testid="button-upload-avatar">
                {avatarMutation.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <ImagePlus className="w-4 h-4 mr-2" />}
                Upload photo
              </Button>
              {user.avatar && (
                <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => avatarMutation.mutate({})}
                  disabled={avatarMutation.isPending} data-testid="button-remove-avatar">
                  Remove
                </Button>
              )}
            </div>
            <div className="grid grid-cols-4 sm:grid-cols-6 gap-3 flex-1">
              {AVATARS.map(({ emoji }, i) => (
                <button
                  key={emoji}
                  type="button"
                  aria-label={`Picture ${i + 1}: ${emoji}`}
                  aria-pressed={user.avatar === `preset:${i}`}
                  disabled={avatarMutation.isPending}
                  onClick={() => avatarMutation.mutate({ preset: i })}
                  className={cn("rounded-full transition-transform hover:scale-110", user.avatar === `preset:${i}` && "ring-2 ring-white")}
                  data-testid={`avatar-preset-${i}`}
                >
                  <PersonAvatar person={{ ...user, avatar: `preset:${i}` }} className="w-12 h-12" />
                </button>
              ))}
            </div>
          </CardContent>
        </Card>}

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

        {user && <EmailCard user={user} />}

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
                <Label htmlFor="new-password">New password</Label>
                <PasswordInput id="new-password" autoComplete="new-password" required maxLength={200}
                  value={newPassword} onChange={(e) => setNewPassword(e.target.value)} data-testid="input-new-password" />
                <PasswordRules password={newPassword} about={about} />
              </div>
              <Button type="submit" disabled={passwordMutation.isPending || passwordProblem(newPassword, about) !== null} data-testid="button-change-password">
                {passwordMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                Change password
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="glassmorphism">
          <CardHeader>
            <CardTitle className="flex items-center text-foreground"><Gauge className="w-5 h-5 mr-2 text-accent" />Graphics</CardTitle>
            <CardDescription>For the 3D scenes on this device. Automatic picks the best that runs smoothly.</CardDescription>
          </CardHeader>
          <CardContent>
            <Select
              value={String(graphics)}
              onValueChange={(value) => setGraphicsChoice(value === "auto" ? "auto" : (Number(value) as GraphicsChoice))}
            >
              <SelectTrigger className="bg-input border-border sm:w-72" aria-label="Graphics quality" data-testid="select-graphics">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">Automatic</SelectItem>
                {QUALITIES.map(({ name }, level) => <SelectItem key={name} value={String(level)}>{name}</SelectItem>)}
              </SelectContent>
            </Select>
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
