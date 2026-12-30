import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Copy, Link2, MessageCircle, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";

const MESSAGE = "Let's share a little universe: we raise a pet together, keep our memories as stars and play games for two 💜";

/** Makes a link that turns the person who opens it into a friend. */
export function InviteLink() {
  const { toast } = useToast();
  const [link, setLink] = useState("");

  const createMutation = useMutation({
    mutationFn: async (): Promise<{ code: string }> => (await apiRequest("POST", "/api/invites", {})).json(),
    onSuccess: ({ code }) => setLink(`${window.location.origin}/invite/${code}`),
    onError: (error: Error) => toast({ title: "Couldn't make a link", description: error.message, variant: "destructive" }),
  });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast({ title: "Link copied", description: "Paste it in a message to your friend." });
    } catch {
      toast({ title: "Couldn't copy the link", description: "Please select it and copy it yourself.", variant: "destructive" });
    }
  };

  // Closing the share menu without choosing an app is not an error.
  const share = () => navigator.share({ title: "Glimmer", text: MESSAGE, url: link }).catch(() => {});

  if (!link) {
    return (
      <Button
        type="button"
        variant="outline"
        className="w-full glassmorphism border-border"
        disabled={createMutation.isPending}
        onClick={() => createMutation.mutate()}
        data-testid="button-create-invite"
      >
        <Link2 className="w-4 h-4 mr-2" />
        {createMutation.isPending ? "Making your link..." : "Invite with a link"}
      </Button>
    );
  }
  return (
    <div className="space-y-3" data-testid="invite-link">
      <Input
        readOnly
        value={link}
        aria-label="Your invitation link"
        onFocus={(event) => event.target.select()}
        className="bg-input border-border text-foreground"
        data-testid="input-invite-link"
      />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="flex-1 glassmorphism border-border" onClick={copy} data-testid="button-copy-invite">
          <Copy className="w-4 h-4 mr-2" />Copy
        </Button>
        <Button asChild variant="outline" className="flex-1 glassmorphism border-border">
          <a href={`https://wa.me/?text=${encodeURIComponent(`${MESSAGE} ${link}`)}`} target="_blank" rel="noreferrer" data-testid="link-whatsapp">
            <MessageCircle className="w-4 h-4 mr-2" />WhatsApp
          </a>
        </Button>
        {"share" in navigator && (
          <Button type="button" variant="outline" className="flex-1 glassmorphism border-border" onClick={share} data-testid="button-share-invite">
            <Share2 className="w-4 h-4 mr-2" />Share
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        For one person, for 14 days. Whoever opens it first can become your friend, so don't post it in public.
      </p>
      <Button type="button" variant="ghost" size="sm" className="w-full text-muted-foreground" disabled={createMutation.isPending} onClick={() => createMutation.mutate()}>
        Make another link for someone else
      </Button>
    </div>
  );
}
