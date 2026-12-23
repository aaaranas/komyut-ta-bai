"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { consentIsCurrent } from "@/core/sensing/consent";
import { api, type Identity } from "@/lib/api";
import { useConsent } from "@/lib/consent";

interface IdentityValue {
  /** Null while loading or when the server can't be reached. */
  identity: Identity | null;
  /** Reporting is possible: signed in, or no sign-in is configured (dev mode). */
  canContribute: boolean;
  reload: () => Promise<void>;
}

const IdentityContext = createContext<IdentityValue | null>(null);

export function IdentityProvider({ children }: { children: React.ReactNode }) {
  const [identity, setIdentity] = useState<Identity | null>(null);
  const consent = useConsent();
  const reload = useCallback(async () => {
    try {
      setIdentity(await api.identity());
    } catch {
      setIdentity(null);
    }
  }, []);

  useEffect(() => {
    // Identity depends on browser cookies and the device id.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload();
    const onOnline = () => void reload();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [reload]);

  const canContribute = identity !== null && (identity.mode === "dev" || identity.signed_in);

  // The accepted version, time, and switches are recorded with the account.
  useEffect(() => {
    if (canContribute && consentIsCurrent(consent)) void api.saveConsent(consent).catch(() => {});
  }, [canContribute, consent]);

  const value = useMemo(() => ({ identity, canContribute, reload }), [identity, canContribute, reload]);
  return <IdentityContext.Provider value={value}>{children}</IdentityContext.Provider>;
}

export function useIdentity(): IdentityValue {
  const value = useContext(IdentityContext);
  if (!value) throw new Error("useIdentity must be used inside IdentityProvider");
  return value;
}
