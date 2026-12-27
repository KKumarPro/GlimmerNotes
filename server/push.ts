import { generateVAPIDKeys, sendNotification, WebPushError, type VapidKeys } from "web-push";
import type { PushSubscriptionRow } from "@shared/schema";
import { isTest } from "./env";
import { logError } from "./log";
import { storage } from "./storage";

export interface PushMessage {
  title: string;
  body: string;
  /** The page to open. */
  url: string;
  /** A newer message with the same tag replaces the older one. */
  tag: string;
}

/** Browser makers ask for an address, to tell the sender about problems. */
const CONTACT = process.env.RENDER_EXTERNAL_URL || "https://github.com/KKumarPro/GlimmerNotes";

/** The server's own key pair. It is made once and kept in the database, so there is nothing to set up. */
let keys: Promise<VapidKeys> | undefined;
export function pushKeys() {
  keys ??= storage.getOrCreateSetting("push-keys", () => generateVAPIDKeys()).catch((error) => {
    keys = undefined;
    throw error;
  });
  return keys;
}

/** Only the push services of real browsers, or the server could be made to call any address. */
export function isPushService(endpoint: string): boolean {
  try {
    const { protocol, hostname, port } = new URL(endpoint);
    return protocol === "https:" && port === "" && (
      hostname === "fcm.googleapis.com"
      || [".push.services.mozilla.com", ".notify.windows.com", ".push.apple.com"].some((end) => hostname.endsWith(end)));
  } catch {
    return false;
  }
}

/** Messages that the tests would have sent. */
export const pushed: (PushMessage & { endpoint: string })[] = [];

async function send(subscription: PushSubscriptionRow, message: PushMessage) {
  const { endpoint, p256dh, auth } = subscription;
  if (isTest) {
    pushed.push({ ...message, endpoint });
    return;
  }
  const { publicKey, privateKey } = await pushKeys();
  try {
    await sendNotification({ endpoint, keys: { p256dh, auth } }, JSON.stringify(message), {
      TTL: 24 * 60 * 60, urgency: "high", timeout: 10_000,
      vapidDetails: { subject: CONTACT, publicKey, privateKey },
    });
  } catch (error) {
    // The browser was removed, or its owner has turned notifications off.
    if (error instanceof WebPushError && (error.statusCode === 404 || error.statusCode === 410)) {
      await storage.deletePushSubscription(endpoint);
    } else {
      logError("Could not send a push message", error, { service: new URL(endpoint).hostname });
    }
  }
}

/** Shows a message on every device of a user, even while Glimmer is closed. */
export async function pushTo(userId: string, message: PushMessage): Promise<void> {
  try {
    const subscriptions = await storage.getPushSubscriptions(userId);
    await Promise.all(subscriptions.map((subscription) => send(subscription, message)));
  } catch (error) {
    logError("Could not send push messages", error);
  }
}
