import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation } from "wouter";
import { pageInfo } from "@shared/pages";
import type { ClientEvent, ServerEvent } from "@shared/events";
import type { ChatMessage, NotificationWithActor } from "@shared/schema";
import { ToastAction } from "@/components/ui/toast";
import { useToast } from "@/hooks/use-toast";
import { chime } from "@/lib/chime";
import { pushState, syncPush } from "@/lib/push";
import { queryClient } from "@/lib/queryClient";
import { useAuth } from "./use-auth";
import { isShown, NOTIFICATIONS_KEY, notificationText, useNotifications, useReadWhileShown, useVisible } from "./use-notifications";

interface Live {
  isConnected: boolean;
  /** Friends who are writing to the user right now. */
  typing: ReadonlySet<string>;
  /** For each game, whether the other player is looking at it. */
  presence: Readonly<Record<string, boolean>>;
  /** Call it on every key: it only tells the friend now and then. */
  sayTyping: (friendId: string) => void;
}

const SocketContext = createContext<Live>({ isConnected: false, typing: new Set(), presence: {}, sayTyping: () => {} });

const TYPING_SHOWN_MS = 4000;
const TYPING_SAID_MS = 2000;

const refresh = (...keys: string[]) =>
  keys.forEach((key) => queryClient.invalidateQueries({ queryKey: [key] }));

/** Adds a message to an open conversation, once. */
export function addChatMessage(friendId: string, message: ChatMessage, replaceId?: string) {
  queryClient.setQueryData<ChatMessage[]>(["/api/chat", friendId], (messages) =>
    messages && [
      ...messages.filter((m) => m.id !== message.id && m.id !== replaceId),
      message,
    ]);
}

const gameIn = (location: string) => location.match(/^\/games\/([^/]+)$/)?.[1] ?? null;

/** Keeps loaded data up to date while the server pushes changes. */
export function SocketProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [location, navigate] = useLocation();
  const visible = useVisible();
  const { unread } = useNotifications();
  const [isConnected, setIsConnected] = useState(false);
  const [typing, setTyping] = useState<ReadonlySet<string>>(new Set());
  const [presence, setPresence] = useState<Record<string, boolean>>({});
  const socketRef = useRef<WebSocket>();
  const saidTyping = useRef({ to: "", at: 0 });
  const userId = user?.id;

  useReadWhileShown(location);

  const say = useCallback((event: ClientEvent) => {
    if (socketRef.current?.readyState === WebSocket.OPEN) socketRef.current.send(JSON.stringify(event));
  }, []);

  // The server needs to know who is looking, so that phones only buzz when nobody is.
  useEffect(() => {
    if (isConnected) say({ type: "state", visible, gameId: gameIn(location) });
  }, [isConnected, visible, location, say]);

  useEffect(() => {
    // Visitors, and search engines, see what a page is about.
    document.title = !userId ? pageInfo(location).title : unread.length > 0 ? `(${unread.length}) Glimmer` : "Glimmer";
  }, [unread.length, userId, location]);

  useEffect(() => {
    if (userId) syncPush().catch(() => { /* It is tried again at the next visit. */ });
  }, [userId]);

  // Someone clicked on a notification of the phone or computer.
  useEffect(() => {
    const open = ({ data }: MessageEvent) => { if (data?.type === "open") navigate(data.url); };
    navigator.serviceWorker?.addEventListener("message", open);
    return () => navigator.serviceWorker?.removeEventListener("message", open);
  }, [navigate]);

  useEffect(() => {
    if (!userId) return;
    let socket: WebSocket;
    let retryTimer: ReturnType<typeof setTimeout>;
    let attempts = 0;
    let stopped = false;
    const typingTimers = new Map<string, ReturnType<typeof setTimeout>>();
    /** What friends wrote last, to show it with the news about it. */
    const lastWords = new Map<string, string>();

    const stopTyping = (friendId: string) => {
      clearTimeout(typingTimers.get(friendId));
      setTyping((all) => (all.has(friendId) ? new Set([...all].filter((id) => id !== friendId)) : all));
    };

    const announce = (notification: NotificationWithActor, urgent: boolean) => {
      queryClient.setQueryData<NotificationWithActor[]>(NOTIFICATIONS_KEY, (all) =>
        all && [notification, ...all.filter(({ id }) => id !== notification.id)]);
      const { link, type, actorId } = notification;
      if (isShown(link) && !urgent) return;
      if (document.visibilityState === "visible") chime();
      // In the background, the device makes its own sound if notifications are on.
      else void pushState().then((state) => { if (state !== "on") chime(); });
      const { name, text } = notificationText(notification);
      const words = type === "chat" && actorId ? lastWords.get(actorId) : undefined;
      const { dismiss } = toast({
        title: name ?? "Glimmer",
        description: words ?? text,
        duration: 7000,
        action: isShown(link) ? undefined : (
          <ToastAction altText="Open" onClick={() => { dismiss(); navigate(link); }} data-testid="toast-open">Open</ToastAction>
        ),
      });
    };

    const handleEvent = (event: ServerEvent) => {
      switch (event.type) {
        case "chat": {
          const { senderId, receiverId, content } = event.message;
          addChatMessage(senderId === userId ? receiverId! : senderId, event.message);
          if (senderId !== userId) {
            lastWords.set(senderId, content.length > 90 ? `${content.slice(0, 90)}...` : content);
            stopTyping(senderId);
          }
          refresh("/api/friends", "/api/friends/conversations");
          break;
        }
        case "seen":
          queryClient.setQueryData<ChatMessage[]>(["/api/chat", event.by], (messages) => messages?.map((message) =>
            message.senderId === userId && !message.readAt ? { ...message, readAt: new Date() } : message));
          break;
        case "typing":
          setTyping((all) => (all.has(event.from) ? all : new Set([...all, event.from])));
          clearTimeout(typingTimers.get(event.from));
          typingTimers.set(event.from, setTimeout(() => stopTyping(event.from), TYPING_SHOWN_MS));
          break;
        case "friends":
          refresh("/api/friends", "/api/friends/conversations", "/api/dashboard");
          break;
        case "pet":
          refresh("/api/pet", "/api/pet/partners", "/api/friends", "/api/dashboard");
          break;
        case "memory":
          refresh("/api/memories", "/api/friends", "/api/dashboard");
          break;
        case "game":
          refresh("/api/games", "/api/friends", "/api/dashboard");
          break;
        case "presence":
          setPresence((all) => ({ ...all, [event.gameId]: event.here }));
          break;
        case "notification":
          announce(event.notification, event.urgent);
          break;
        case "read":
          refresh(NOTIFICATIONS_KEY[0]);
          break;
      }
    };

    const connect = () => {
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      socket = new WebSocket(`${protocol}//${window.location.host}/ws`);
      socketRef.current = socket;

      socket.onopen = () => {
        setIsConnected(true);
        // Catch up on anything that was missed while disconnected.
        if (attempts > 0) queryClient.invalidateQueries();
        attempts = 0;
      };
      socket.onmessage = (message) => handleEvent(JSON.parse(message.data));
      socket.onclose = () => {
        if (stopped) return;
        setIsConnected(false);
        setPresence({});
        const delay = Math.min(1000 * 2 ** attempts, 30_000);
        attempts += 1;
        retryTimer = setTimeout(connect, delay);
      };
    };

    connect();
    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      typingTimers.forEach((timer) => clearTimeout(timer));
      socket.close();
      setIsConnected(false);
      setTyping(new Set());
      setPresence({});
    };
  }, [userId, toast, navigate]);

  const sayTyping = useCallback((friendId: string) => {
    const now = Date.now();
    if (saidTyping.current.to === friendId && now - saidTyping.current.at < TYPING_SAID_MS) return;
    saidTyping.current = { to: friendId, at: now };
    say({ type: "typing", to: friendId });
  }, [say]);

  const live = useMemo(() => ({ isConnected, typing, presence, sayTyping }), [isConnected, typing, presence, sayTyping]);
  return <SocketContext.Provider value={live}>{children}</SocketContext.Provider>;
}

export const useSocket = () => useContext(SocketContext);
