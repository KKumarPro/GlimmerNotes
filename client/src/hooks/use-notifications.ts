import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { NotificationWithActor } from "@shared/schema";
import { personName } from "@/components/PersonAvatar";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useAuth } from "./use-auth";

export const NOTIFICATIONS_KEY = ["/api/notifications"];

export function useNotifications() {
  const { user } = useAuth();
  const { data = [] } = useQuery<NotificationWithActor[]>({ queryKey: NOTIFICATIONS_KEY, enabled: user !== null });
  const unread = data.filter((notification) => !notification.readAt);
  return { notifications: data, unread };
}

/** "Ravi sent you 3 messages" */
export function notificationText({ actor, type, text, count }: NotificationWithActor): { name: string | null; text: string } {
  return {
    name: actor && personName(actor),
    text: type === "chat" && count > 1 ? `sent you ${count} messages` : text,
  };
}

/** Whether a page shows what a notification is about. Links may have a query behind the page. */
export const belongsTo = (link: string, page: string) => link === page || link.startsWith(`${page}?`);

export async function markRead(link?: string) {
  const now = new Date();
  queryClient.setQueryData<NotificationWithActor[]>(NOTIFICATIONS_KEY, (all) => all?.map((entry) =>
    !entry.readAt && (link === undefined || belongsTo(entry.link, link)) ? { ...entry, readAt: now } : entry));
  await apiRequest("POST", "/api/notifications/read", { link }).catch(() => {
    void queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_KEY });
  });
}

/** Pages that are on screen now, some more than once. */
const shown = new Map<string, number>();
export const isShown = (link: string) =>
  document.visibilityState === "visible" && Array.from(shown.keys()).some((page) => belongsTo(link, page));

export function useVisible() {
  const [visible, setVisible] = useState(document.visibilityState === "visible");
  useEffect(() => {
    const update = () => setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  return visible;
}

/** While a page is on screen, everything that belongs to it counts as read. */
export function useReadWhileShown(page: string) {
  const visible = useVisible();
  const { unread } = useNotifications();
  useEffect(() => {
    shown.set(page, (shown.get(page) ?? 0) + 1);
    return () => {
      const left = shown.get(page)! - 1;
      if (left > 0) shown.set(page, left); else shown.delete(page);
    };
  }, [page]);
  const latest = unread.filter(({ link }) => belongsTo(link, page)).map(({ id, count }) => `${id}${count}`).join();
  useEffect(() => {
    if (visible && latest) void markRead(page);
  }, [visible, latest, page]);
}
