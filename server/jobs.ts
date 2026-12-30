import { refreshThrowawayList } from "./email-address";
import { log, logError } from "./log";
import { announceReadyEggs } from "./notify";
import { storage } from "./storage";

const HOUR_MS = 60 * 60_000;

/** Deletes data that has expired, even when nobody opens the app. */
export async function cleanUp() {
  const [messages] = await Promise.all([
    storage.deleteExpiredChatMessages(),
    storage.deleteOldRequests(),
    storage.deleteExpiredSessions(),
    storage.deleteOldHistory(),
    storage.deleteOldEmailCodes(),
    storage.deleteOldInvites(),
    storage.deleteOldNotifications(),
    announceReadyEggs(),
  ]);
  if (messages > 0) log("Deleted expired chat messages", { messages });
}

export function startJobs(): () => void {
  const run = () => void cleanUp().catch((error) => logError("Cleanup failed", error));
  run();
  const timer = setInterval(run, HOUR_MS);
  timer.unref();
  void refreshThrowawayList();
  const listTimer = setInterval(() => void refreshThrowawayList(), 24 * HOUR_MS);
  listTimer.unref();
  return () => {
    clearInterval(timer);
    clearInterval(listTimer);
  };
}
