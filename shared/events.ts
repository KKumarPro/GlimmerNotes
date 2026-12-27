import type { ChatMessage, NotificationWithActor } from "./schema";

/** Events the server pushes to the browser over the WebSocket. */
export type ServerEvent =
  | { type: "chat"; message: ChatMessage }
  /** A friend has read everything that was sent to them so far. */
  | { type: "seen"; by: string }
  | { type: "typing"; from: string }
  | { type: "friends" }
  | { type: "pet" }
  | { type: "memory" }
  | { type: "game"; gameId: string }
  /** Whether the other player is looking at the game right now. */
  | { type: "presence"; gameId: string; here: boolean }
  /** Something the user should hear about. Urgent ones are shown even on the page they belong to. */
  | { type: "notification"; notification: NotificationWithActor; urgent: boolean }
  /** Notifications were read in another tab or on another device. */
  | { type: "read" };

/** The little that browsers say over the WebSocket. Everything else goes through the API. */
export type ClientEvent =
  /** Whether someone looks at this tab, and which game it shows. */
  | { type: "state"; visible: boolean; gameId: string | null }
  | { type: "typing"; to: string };
