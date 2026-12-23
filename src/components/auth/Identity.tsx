"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { signInWithGoogle, signOutOfGoogle } from "@/app/actions/auth";
import { useIdentity } from "@/components/providers/IdentityProvider";
import { Button } from "@/components/ui/button";
import { allows, consentIsCurrent } from "@/core/sensing/consent";
import { setChoice, setWelcomed, useConsent } from "@/lib/consent";
import { cn } from "@/lib/utils";

export function DevModeChip({ className }: { className?: string }) {
  return (
    <p className={cn("rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground", className)}>
      <span className="font-semibold text-foreground">Dev mode.</span> Google sign-in isn&apos;t configured on this
      server, so contributions use this device&apos;s pseudonym.
    </p>
  );
}

export function SignInButton({ label = "Sign in with Google", className }: { label?: string; className?: string }) {
  const pathname = usePathname();
  const query = useSearchParams().toString();
  return (
    <form action={signInWithGoogle.bind(null, `${pathname}${query ? `?${query}` : ""}`)}>
      <Button type="submit" size="lg" className={className}>
        {label}
      </Button>
    </form>
  );
}

export function SignOutButton({ redirectTo }: { redirectTo?: string }) {
  const pathname = usePathname();
  return (
    <form action={signOutOfGoogle.bind(null, redirectTo ?? pathname ?? "/")}>
      <Button type="submit" variant="outline">
        Sign out
      </Button>
    </form>
  );
}

/**
 * Shows `children` once the person may contribute; otherwise the one step
 * that's missing: accepting the terms, turning reporting on, or signing in.
 * Planning never goes through this.
 */
export function ContributionGate({ children, compact = false }: { children: React.ReactNode; compact?: boolean }) {
  const { identity, canContribute, reload } = useIdentity();
  const consent = useConsent();

  const step = !consentIsCurrent(consent)
    ? {
        title: "Read the terms first",
        text: "Reporting is for people 18 and older who agree to how reports are used.",
        action: (
          <Button size="lg" onClick={() => setWelcomed(false)}>
            Read and choose
          </Button>
        ),
      }
    : !allows(consent, "reporting")
      ? {
          title: "Reporting is off",
          text: "You turned it off, or haven't turned it on yet. You can change this any time in Me.",
          action: (
            <Button size="lg" onClick={() => setChoice("reporting", true)}>
              Turn on reporting
            </Button>
          ),
        }
      : identity === null
        ? {
            title: "Can't reach the server",
            text: "Reporting needs a connection.",
            action: (
              <Button size="lg" variant="outline" onClick={() => void reload()}>
                Try again
              </Button>
            ),
          }
        : !canContribute
          ? {
              title: "Sign in to report",
              text: "One person counts once. Others see only a random nickname, never your name or email.",
              action: <SignInButton />,
            }
          : null;

  if (step === null) return <>{children}</>;
  return (
    <div className={cn("rounded-xl border p-4", compact ? "mt-3" : "mt-6")}>
      <p className="text-base font-semibold">{step.title}</p>
      <p className="mb-3 mt-1 max-w-prose text-sm text-muted-foreground">{step.text}</p>
      {step.action}
    </div>
  );
}
