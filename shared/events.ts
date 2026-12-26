import type { ChatMessage } from "./schema";

/** Events the server pushes to the browser over the WebSocket. */
export type ServerEvent =
  | { type: "chat"; message: ChatMessage }
  /** requestFrom is set when someone sent a new friend request. */
  | { type: "friends"; requestFrom?: string }
  | { type: "pet" }
  /** challenger is set when someone started a new game. */
  | { type: "game"; gameId: string; challenger?: string };
