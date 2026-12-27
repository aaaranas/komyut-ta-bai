"use client";

import PageTitle from "@/components/common/PageTitle";
import { Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { UnverifiedTag } from "@/components/common/badges";
import NoRoutesYet from "@/components/common/NoRoutesYet";
import RoutePlate from "@/components/common/RoutePlate";
import { FilterTabs } from "@/components/ui/filter-tabs";
import { allRoutes, scopeOf } from "@/core/transit/catalog";
import { describeFare } from "@/core/transit/fare";
import { headwaySummary } from "@/core/transit/service";
import type { Mode, Route } from "@/core/transit/types";
import { MODE_CONFIG, MODE_ORDER, routeCode, routeSubtitle, routeTitle } from "@/lib/presentation";

type ModeFilter = Mode | "all";

const sortedRoutes = () => [...allRoutes()].sort(
  (a, b) =>
    Number(a.provenance.status === "unverified") - Number(b.provenance.status === "unverified") ||
    MODE_ORDER.indexOf(a.mode) - MODE_ORDER.indexOf(b.mode) ||
    routeCode(a).localeCompare(routeCode(b), "en", { numeric: true })
);

function matches(route: Route, needle: string): boolean {
  if (!needle) return true;
  const haystack = `${routeCode(route)} ${route.name} ${route.operator}`.toLowerCase();
  return haystack.includes(needle);
}

function RouteRow({ route }: { route: Route }) {
  return (
    <Link href={`/routes/${route.id}`} className="flex items-start gap-3 py-3 hover:bg-accent/60 sm:-mx-2 sm:rounded-lg sm:px-2">
      <RoutePlate route={route} />
      <div className="min-w-0 flex-1">
        <p className="text-[0.9375rem] font-medium leading-snug">{routeTitle(route)}</p>
        <p className="text-xs text-muted-foreground">
          {routeSubtitle(route)}
          {route.provenance.status === "unverified" && <UnverifiedTag className="ml-2" />}
          {scopeOf(route) !== "metro" && (
            <span className="ml-2 text-[0.6875rem] font-semibold">
              {scopeOf(route) === "partial" ? "Metro Cebu part only" : "Outside study area"}
            </span>
          )}
        </p>
      </div>
      <div className="hidden shrink-0 text-right text-xs text-muted-foreground sm:block">
        <p>{describeFare(route.fare)}</p>
        <p>{headwaySummary(route)}</p>
      </div>
    </Link>
  );
}

export default function RouteBrowser() {
  const [filter, setFilter] = useState<ModeFilter>("all");
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const visible = useMemo(
    () => sortedRoutes().filter((route) => (filter === "all" || route.mode === filter) && matches(route, needle)),
    [filter, needle]
  );
  const routes = allRoutes();
  const unverified = routes.filter((route) => route.provenance.status === "unverified").length;
  const modes = MODE_ORDER.filter((mode) => routes.some((route) => route.mode === mode));

  if (routes.length === 0) {
    return (
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-16 pt-8">
        <PageTitle>Routes</PageTitle>
        <NoRoutesYet className="mt-3 max-w-prose" />
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-16 pt-8">
      <PageTitle>Routes</PageTitle>
      <p className="mt-1 text-sm text-muted-foreground">
        {routes.length} route{routes.length === 1 ? "" : "s"}{unverified > 0 && `, ${unverified} not yet field-checked`}.
      </p>

      <div className="mt-6 flex items-center gap-2 rounded-lg border border-input px-3 focus-within:border-ring">
        <Search className="size-4 text-muted-foreground" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search by code or place, e.g. 01K or Talisay"
          aria-label="Search routes"
          className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
        />
      </div>

      {modes.length > 1 && (
        <FilterTabs
          label="Filter by mode"
          value={filter}
          onChange={setFilter}
          options={[{ value: "all", label: "All" }, ...modes.map((mode) => ({ value: mode, label: MODE_CONFIG[mode].label }))]}
          className="mt-2"
        />
      )}

      {visible.length === 0 ? (
        <p className="mt-8 text-sm text-muted-foreground">No routes match. Try a different code or place.</p>
      ) : (
        <ul className="mt-4 divide-y border-y">
          {visible.map((route) => (
            <li key={route.id}>
              <RouteRow route={route} />
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
