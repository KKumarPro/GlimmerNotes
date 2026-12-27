import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import type { ServerEvent } from "@shared/events";
import type { ChatMessage } from "@shared/schema";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "./use-auth";

const SocketContext = createContext<{ isConnected: boolean }>({ isConnected: false });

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

/** Keeps loaded data up to date while the server pushes changes. */
export function SocketProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [isConnected, setIsConnected] = useState(false);
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    let socket: WebSocket;
    let retryTimer: ReturnType<typeof setTimeout>;
    let attempts = 0;
    let stopped = false;

    const handleEvent = (event: ServerEvent) => {
      switch (event.type) {
        case "chat": {
          const { senderId, receiverId } = event.message;
          addChatMessage(senderId === userId ? receiverId! : senderId, event.message);
          refresh("/api/friends", "/api/friends/conversations");
          break;
        }
        case "friends":
          refresh("/api/friends", "/api/friends/conversations", "/api/dashboard");
          if (event.requestFrom) {
            toast({ title: "New friend request", description: `${event.requestFrom} wants to connect.` });
          }
          break;
        case "pet":
          refresh("/api/pet", "/api/pet/partners", "/api/friends", "/api/dashboard");
          if (event.notice) toast({ title: "Your pet", description: event.notice });
          break;
        case "memory":
          refresh("/api/memories", "/api/friends", "/api/dashboard");
          toast({ title: "A new star in your universe", description: `${event.from} shared a memory: ${event.title}` });
          break;
        case "game":
          refresh("/api/games", "/api/friends", "/api/dashboard");
          if (event.challenger) {
            toast({ title: "New game", description: `${event.challenger} challenged you! Find it under Games.` });
          }
          break;
      }
    };

    const connect = () => {
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      socket = new WebSocket(`${protocol}//${window.location.host}/ws`);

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
        const delay = Math.min(1000 * 2 ** attempts, 30_000);
        attempts += 1;
        retryTimer = setTimeout(connect, delay);
      };
    };

    connect();
    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      socket.close();
      setIsConnected(false);
    };
  }, [userId, toast]);

  return <SocketContext.Provider value={{ isConnected }}>{children}</SocketContext.Provider>;
}

export const useSocket = () => useContext(SocketContext);
