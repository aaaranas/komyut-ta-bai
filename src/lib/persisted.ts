import { useSyncExternalStore } from "react";
import { readJson, writeJson } from "@/lib/storage";

/** A value kept in localStorage and shared by every component and tab that reads it. */
export interface Persisted<T> {
  get: () => T;
  set: (next: T | ((current: T) => T)) => void;
  use: () => T;
}

export function persisted<T>(key: string, fallback: T, parse: (raw: unknown) => T): Persisted<T> {
  const listeners = new Set<() => void>();
  let cached: { value: T } | null = null;

  const get = (): T => {
    if (typeof window === "undefined") return fallback;
    if (!cached) {
      const raw = readJson<unknown>(key, null);
      cached = { value: raw === null ? fallback : parse(raw) };
    }
    return cached.value;
  };
  const subscribe = (listener: () => void) => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== key) return;
      cached = null;
      listener();
    };
    listeners.add(listener);
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", onStorage);
    };
  };
  return {
    get,
    set: (next) => {
      const value = typeof next === "function" ? (next as (current: T) => T)(get()) : next;
      cached = { value };
      writeJson(key, value);
      listeners.forEach((listener) => listener());
    },
    use: () => useSyncExternalStore(subscribe, get, () => fallback),
  };
}
