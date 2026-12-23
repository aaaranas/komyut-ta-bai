"use client";

import { WifiOff } from "lucide-react";
import { useSyncExternalStore } from "react";

function subscribe(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

export default function OfflineIndicator() {
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true // assume online during prerender
  );

  if (online) return null;

  return (
    <div role="alert" className="flex items-center justify-center gap-2 bg-foreground px-4 py-3 text-center text-sm font-medium text-background">
      <WifiOff className="size-4 shrink-0" />
      No connection. Komyut ta Bai needs mobile data or Wi-Fi for alerts, reports, and up-to-date trips.
    </div>
  );
}
