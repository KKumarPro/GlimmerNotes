import { apiRequest } from "@/lib/queryClient";

/**
 * "install": iPhones only allow notifications for apps on the home screen.
 * "blocked": the user said no, which only they can change in the browser.
 */
export type PushState = "on" | "off" | "blocked" | "install" | "unsupported";

const OFF_KEY = "glimmer-push-off";

const turnedOff = () => {
  try { return localStorage.getItem(OFF_KEY) === "1"; } catch { return false; }
};
const rememberOff = (off: boolean) => {
  try { off ? localStorage.setItem(OFF_KEY, "1") : localStorage.removeItem(OFF_KEY); } catch { /* private window */ }
};

const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const isAppleMobile = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Mac") && navigator.maxTouchPoints > 1);

export async function pushState(): Promise<PushState> {
  if (!supported()) return isAppleMobile() ? "install" : "unsupported";
  if (Notification.permission === "denied") return "blocked";
  if (Notification.permission !== "granted" || turnedOff()) return "off";
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ? "on" : "off";
}

function keyBytes(key: string) {
  const text = atob(key.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(text, (sign) => sign.charCodeAt(0));
}

const sameKey = (a: ArrayBuffer | null | undefined, b: Uint8Array) => {
  const bytes = a && new Uint8Array(a);
  return Boolean(bytes) && bytes!.length === b.length && bytes!.every((value, i) => value === b[i]);
};

async function subscribe() {
  await navigator.serviceWorker.register("/sw.js");
  const registration = await navigator.serviceWorker.ready;
  const { key } = await (await apiRequest("GET", "/api/push/key")).json();
  const bytes = keyBytes(key);
  let subscription = await registration.pushManager.getSubscription();
  // One that was made for another server never receives anything.
  if (subscription && !sameKey(subscription.options.applicationServerKey, bytes)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
  const { endpoint, keys } = subscription.toJSON();
  await apiRequest("POST", "/api/push", { endpoint, keys });
}

/** Asks for permission, so it has to be called from a click. */
export async function enablePush(): Promise<PushState> {
  if (!supported()) return pushState();
  if (await Notification.requestPermission() !== "granted") return pushState();
  rememberOff(false);
  await subscribe();
  return "on";
}

export async function disablePush(): Promise<PushState> {
  rememberOff(true);
  const subscription = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  if (subscription) {
    await apiRequest("DELETE", "/api/push", { endpoint: subscription.endpoint });
    await subscription.unsubscribe();
  }
  return pushState();
}

/** Connects this browser with a new login. It never asks for anything. */
export async function syncPush() {
  if (supported() && Notification.permission === "granted" && !turnedOff()) await subscribe();
}
