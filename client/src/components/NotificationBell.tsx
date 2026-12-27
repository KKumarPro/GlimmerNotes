import { useEffect, useState } from "react";
import { Bell, BellRing, Gamepad2, Heart, MessageCircle, Star, UserPlus, Volume2, VolumeX } from "lucide-react";
import { useLocation } from "wouter";
import type { Notification } from "@shared/schema";
import { PersonAvatar } from "@/components/PersonAvatar";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { markRead, notificationText, useNotifications } from "@/hooks/use-notifications";
import { useToast } from "@/hooks/use-toast";
import { chime, isMuted, setMuted } from "@/lib/chime";
import { disablePush, enablePush, pushState, type PushState } from "@/lib/push";
import { cn } from "@/lib/utils";

const ICONS: Record<Notification["type"], typeof Bell> = {
  chat: MessageCircle, friend: UserPlus, game: Gamepad2, memory: Star, pet: Heart,
};

function ago(date: Date | string) {
  const minutes = Math.floor((Date.now() - new Date(date).getTime()) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes} min`;
  return minutes < 1440 ? `${Math.floor(minutes / 60)} h` : `${Math.floor(minutes / 1440)} d`;
}

const PUSH_EVENT = "glimmer:push";

/** Turns notifications of the phone or computer on and off. */
export function usePush() {
  const { toast } = useToast();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const update = () => void pushState().then(setState);
    update();
    // The dashboard and the bell show the same switch.
    window.addEventListener(PUSH_EVENT, update);
    return () => window.removeEventListener(PUSH_EVENT, update);
  }, []);
  const toggle = async () => {
    setBusy(true);
    try {
      const next = await (state === "on" ? disablePush() : enablePush());
      setState(next);
      window.dispatchEvent(new Event(PUSH_EVENT));
      if (next === "on") toast({ title: "Notifications are on 🔔", description: "You'll hear from your friends even when Glimmer is closed." });
      if (next === "blocked") toast({ title: "Your browser blocks notifications", description: "Allow them for this site in the browser's settings, then try again." });
    } catch {
      toast({ title: "That didn't work", description: "This browser couldn't turn on notifications. Please try again or use another browser.", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };
  return { state, busy, toggle };
}

const PUSH_HINTS: Partial<Record<PushState, string>> = {
  blocked: "This browser blocks notifications for Glimmer. You can allow them in its site settings.",
  install: "On an iPhone or iPad: tap Share, then \"Add to Home Screen\". Open Glimmer from there, and you can turn on notifications here.",
  unsupported: "This browser can't show notifications while Glimmer is closed.",
};

export function NotificationBell() {
  const [, navigate] = useLocation();
  const { notifications, unread } = useNotifications();
  const [muted, setMute] = useState(isMuted);
  const push = usePush();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="relative p-2" aria-label={`Notifications, ${unread.length} new`} data-testid="button-notifications">
          {unread.length > 0 ? <BellRing className="w-5 h-5" /> : <Bell className="w-5 h-5" />}
          {unread.length > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-5 h-5 px-1 rounded-full bg-accent text-white text-xs font-bold flex items-center justify-center" data-testid="unread-count">
              {unread.length > 9 ? "9+" : unread.length}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="glassmorphism border-border/50 w-80 max-w-[calc(100vw-1rem)] p-0" data-testid="notification-list">
        <div className="flex items-center justify-between px-4 py-3 border-b border-border/50">
          <p className="font-semibold text-foreground">Notifications</p>
          {unread.length > 0 && (
            <button type="button" className="text-xs text-muted-foreground hover:text-foreground underline" onClick={() => void markRead()} data-testid="button-read-all">
              Mark all as read
            </button>
          )}
        </div>
        <div className="max-h-80 overflow-y-auto p-1">
          {notifications.length === 0 && <p className="text-sm text-muted-foreground text-center py-8 px-4">Nothing new. Messages, invitations and games will show up here.</p>}
          {notifications.map((notification) => {
            const Icon = ICONS[notification.type];
            const { name, text } = notificationText(notification);
            return (
              <DropdownMenuItem
                key={notification.id}
                className={cn("flex items-start gap-3 p-3 cursor-pointer rounded-lg", !notification.readAt && "bg-primary/15")}
                onSelect={() => { void markRead(notification.link.split("?")[0]); navigate(notification.link); }}
                data-testid={`notification-${notification.type}`}
              >
                {notification.actor
                  ? <PersonAvatar person={notification.actor} className="w-9 h-9 text-sm" />
                  : <span className="w-9 h-9 shrink-0 rounded-full bg-gradient-to-r from-primary to-accent flex items-center justify-center"><Icon className="w-4 h-4 text-white" /></span>}
                <span className="flex-1 min-w-0 text-sm whitespace-normal">
                  <span className="text-foreground break-words">{name && <b>{name} </b>}{text}</span>
                  <span className="flex items-center gap-1 text-xs text-muted-foreground mt-0.5"><Icon className="w-3 h-3" />{ago(notification.createdAt)}</span>
                </span>
                {!notification.readAt && <span className="w-2 h-2 mt-2 rounded-full bg-accent shrink-0" aria-label="New" />}
              </DropdownMenuItem>
            );
          })}
        </div>
        <div className="border-t border-border/50 p-3 space-y-2">
          {push.state && PUSH_HINTS[push.state]
            ? <p className="text-xs text-muted-foreground">{PUSH_HINTS[push.state]}</p>
            : (
              <Button size="sm" className="w-full" variant={push.state === "on" ? "outline" : "default"} disabled={push.busy || !push.state} onClick={() => void push.toggle()} data-testid="button-push">
                <BellRing className="w-4 h-4 mr-2" />
                {push.state === "on" ? "Turn off on this device" : "Notify me even when Glimmer is closed"}
              </Button>
            )}
          <button
            type="button"
            className="flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground"
            onClick={() => { setMuted(!muted); setMute(!muted); if (muted) chime(); }}
            data-testid="button-sound"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            {muted ? "Sound is off" : "Sound is on"}
          </button>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
