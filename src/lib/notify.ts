import { allows } from "@/core/sensing/consent";
import { readConsent } from "@/lib/consent";

export type NotificationSupport = "granted" | "denied" | "default" | "unsupported";

export const notificationSupport = (): NotificationSupport =>
  typeof Notification === "undefined" ? "unsupported" : Notification.permission;

export async function askForNotifications(): Promise<NotificationSupport> {
  if (typeof Notification === "undefined") return "unsupported";
  return Notification.requestPermission();
}

/**
 * Shows a system notification while the app is open in the background. There
 * is no push service, so nothing arrives once the app is closed.
 */
export async function notify(title: string, body: string, url: string): Promise<void> {
  if (!allows(readConsent(), "notifications") || notificationSupport() !== "granted") return;
  if (document.visibilityState === "visible") return;
  const options = { body, icon: "/icon-192.png", tag: url, data: { url } };
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration) await registration.showNotification(title, options);
    else new Notification(title, options);
  } catch {
    // Not supported on this browser; the in-app prompt still shows.
  }
}
