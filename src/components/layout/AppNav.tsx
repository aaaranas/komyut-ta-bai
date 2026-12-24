"use client";

import { BellRing, Map, Megaphone, Navigation, UserRound } from "lucide-react";
import { m } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useConditions } from "@/components/providers/ConditionsProvider";
import { GLIDE } from "@/components/ui/segmented";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/", label: "Plan", Icon: Navigation, match: (p: string) => p === "/" || p.startsWith("/plan") || p.startsWith("/trip") },
  { href: "/map", label: "Map", Icon: Map, match: (p: string) => p.startsWith("/map") || p.startsWith("/routes") },
  { href: "/report", label: "Report", Icon: Megaphone, match: (p: string) => p.startsWith("/report") },
  { href: "/alerts", label: "Alerts", Icon: BellRing, match: (p: string) => p.startsWith("/alerts") },
  { href: "/me", label: "Me", Icon: UserRound, match: (p: string) => p.startsWith("/me") || p.startsWith("/about") },
];

function useAlertCount(): number {
  return useConditions().snapshot?.events.length ?? 0;
}

/** Text navigation for wider screens. */
export function DesktopNav() {
  const pathname = usePathname();
  const alerts = useAlertCount();
  return (
    <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
      {LINKS.map(({ href, label, match }) => {
        const active = match(pathname);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative inline-flex min-h-11 items-center rounded-md px-3 text-sm transition-colors",
              active ? "font-bold text-foreground" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {label}
            {active && <m.span layoutId="nav" transition={GLIDE} className="absolute inset-x-3 bottom-1 h-1 bg-foreground" />}
            {href === "/alerts" && alerts > 0 && <span className="ml-1 tabular-nums text-muted-foreground">{alerts}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

/** Thumb-reachable tab bar on phones. */
export function MobileTabBar() {
  const pathname = usePathname();
  const alerts = useAlertCount();
  return (
    <m.nav
      layoutRoot
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 border-t-[1.5px] border-foreground bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="mx-auto grid max-w-md grid-cols-5">
        {LINKS.map(({ href, label, Icon, match }) => {
          const active = match(pathname);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex min-h-15 flex-col items-center justify-center gap-1 text-xs",
                  active ? "font-bold text-foreground" : "text-muted-foreground"
                )}
              >
                {active && href !== "/report" && <m.span layoutId="tab" transition={GLIDE} className="absolute inset-x-2 top-0 h-1 bg-foreground" />}
                <span
                  className={cn(
                    "relative",
                    // The buzzer: reporting is one press away on every screen.
                    href === "/report" && "-mt-7 grid size-13 place-items-center rounded-full border-2 border-[#12151c] bg-[#c3161c] text-white shadow-[0_3px_0_#12151c] transition-[transform,box-shadow] active:translate-y-[3px] active:shadow-none"
                  )}
                >
                  <Icon className={href === "/report" ? "size-6" : "size-5"} />
                  {href === "/alerts" && alerts > 0 && (
                    <span className="absolute -right-1.5 -top-1 size-2 rounded-full bg-destructive" aria-label={`${alerts} active`} />
                  )}
                </span>
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </m.nav>
  );
}
