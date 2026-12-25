# Architecture

This document traces the research objectives in Chapter 1 of the manuscript to the code that implements them. It also records the design rules that Chapter 2 motivates. Policy numbers live in one file, [`src/core/sensing/policy.ts`](../src/core/sensing/policy.ts). They are **design inputs under evaluation**, not calibrated values.

## Layers

```
┌──────────────────────── client (static pages, PWA) ────────────────────────┐
│ plan · trip · map · report · alerts · me · lab                              │
│ ConditionsProvider ── polls GET /api/conditions every 60 s while visible    │
│ planner runs in the browser: baseline plan + live plan + "usual route today"│
└──────────────────────────────────┬──────────────────────────────────────────┘
                                   │ JSON (ConditionsSnapshot, reports, traces)
┌──────────────────────────────────▼──────────────────────────────────────────┐
│ src/app/api/*  route handlers   →  src/server/*  services + store         │
│ store: PostgreSQL via Prisma (DATABASE_URL) or JSON file (local dev)       │
│ identity: Google sign-in (Auth.js) → salted pseudonym + random nickname    │
│ reports → evidence → reputation → events → graph effects → snapshot         │
└──────────────────────────────────┬──────────────────────────────────────────┘
                                   │ pure functions
┌──────────────────────────────────▼──────────────────────────────────────────┐
│ src/core/*  transit · planner · sensing · hazards · evaluation  (unit tests)│
└─────────────────────────────────────────────────────────────────────────────┘
```

`src/core` has no framework or I/O dependencies. The server and the browser run the same code: the server derives events, and the browser plans trips.

## Objective 1 — curated dataset and graph-based planner

| Concern | Where |
|---|---|
| Authoring format (stops, ordered route stops, fares, hours, headways, optional timetables) | `src/data/schema.ts`, `src/data/*.ts` |
| Normalization: day types, headways parsed from labels, LTFRB PUJ base-km fares, direction, generated walking links | `src/core/transit/normalize.ts` |
| Indexed dataset access | `src/core/transit/catalog.ts` |
| Directed multigraph (one-way records never reversed; parallel edges per route) | `src/core/planner/graph.ts` |
| Waits from service windows (half a headway inside a window; until the window opens otherwise) or from timetables | `src/core/transit/service.ts` |
| Time-dependent Dijkstra over (stop, boarded-route) states, one fare per vehicle, explicit feasibility rules | `src/core/planner/search.ts` |

The feasibility rules are written into the search, not hidden in a combined score:

- no two walking links in a row
- no walking off a vehicle only to re-board it
- at most 20 minutes of generated walking
- an optional limit on the number of rides
- in "cheapest" mode, an arrival bound relative to the fastest trip

A 3-minute transfer friction exists only inside the search and never appears in reported times.

GTFS separates exact timetables from frequency-based service. Informal services are therefore modeled with headway windows, and the dataset records how each headway was established (`published`, `observed`, or `estimate`).

### Dataset snapshots

`src/core/transit/geojson.ts` reads QGIS layers, `validate.ts` checks them, and `src/server/dataset.ts` stores, activates, and freezes snapshots. The browser loads the active one from `/api/dataset` when its version changes (`DatasetProvider`). See [DATASET.md](DATASET.md).

The route maker (`/lab/routes`) is a second way in, next to the QGIS upload. `src/core/transit/route-draft.ts` turns a drawn route into dataset records, `road-line.ts` reads the road service's reply, and `src/server/route-maker.ts` runs the same checks and stores the same kind of snapshot. The manuscript (Sections 3.2.5 and 3.2.10) describes only the QGIS upload, so its text needs this added.

## Objective 2 — participatory sensing subsystem

| Concern | Where |
|---|---|
| Report flow and API | `src/components/report/ReportFlow.tsx`, `src/server/reports.ts` |
| Consent: a version, an 18+ statement, and five switches, enforced on the server too | `src/core/sensing/consent.ts`, `src/lib/consent-text.ts`, `src/server/consent.ts` |
| Identity: Google sign-in → salted pseudonym and random nickname. Without credentials, "dev mode" uses a random device id | `src/auth.ts`, `src/server/identity.ts`, `src/server/access.ts` |
| Active trip: location, wake lock, ride sharing, check-in | `src/components/providers/TripProvider.tsx`, `src/components/trip/` |
| Travel times: trimmed and split into stop-to-stop segments **on the phone**, re-checked on the server, published only as supported medians by time of day | `src/core/sensing/traces.ts`, `src/server/traces.ts` |
| Rides that leave the mapped line → routes to re-check | `detectDeviation`, `flaggedRoutes` in `traces.ts` |
| Confirmation prompts: the phone compares its own position with pending events, so the server never learns it | `src/components/trip/TripDialogs.tsx` |
| Misuse: flags, bursts, suspension, action log | `src/core/sensing/moderation.ts`, `src/server/moderation.ts`, `src/server/audit.ts` |
| Official sources and how their records become evidence | `src/core/hazards/`, `src/server/hazards/` |
| Study area: 13 LGUs; out-of-scope records are flagged, not deleted | `src/core/transit/scope.ts` |

Only a sensor reading at or above its threshold becomes flooding evidence, at the stops inside its stated radius. Advisories and hazard maps are context. Contributions are kept for at most a year, and accounts with them go on `KOMYUT_DELETE_DATA_AFTER`.

## Objective 3 — confidence-weighted, time-decayed scoring

`runPipeline` in `src/core/sensing/events.ts` replays the evidence in arrival order. It is pure, so the live feed, replays, and the evaluation run the same code.

1. **Match** by category, stop, and (for delays and full vehicles) service, within the category's window.
2. **Count each source once**, with its latest statement.
3. **Score**: `C = 1 − ∏(1 − Rᵢ · e^(−Δtᵢ/τₖ))`. Rᵢ is the reputation on arrival, or R_off for an official reading.
4. **Resolve conflicts**: the side whose summed weight leads by δ wins; otherwise the event stays pending.
5. **Publish** at C ≥ θ_pub, **expire** below θ_exp, **clear** when clearances win.
6. **Close edges** only when the event is impassable and C ≥ θ_block. A confirmed closure holds until cleared, for at most 24 h without new evidence.
7. **Update reputation** when the event closes: `R = (r + 1) / (r + s + 2)`, both counts first multiplied by λ. An uncorroborated report changes nothing.

| Event | Graph operation (`effects.ts`, `src/core/planner/conditions.ts`) |
|---|---|
| Flooding, road problem | `w = w₀ · (1 + αₖ · C)`; closed when blocking |
| Delay | Adds C × the reported minutes to that service |
| Full vehicle | Adds C × about one headway of waiting; never disables the route |
| Shared travel times | Replace the baseline hop time with the median for that time of day |
| Rainfall forecast (optional) | A small allowance; never a closure |

## Objective 4 — evaluation support

| Metric | Where |
|---|---|
| Estimate error: MAE and MAPE against field rides, by condition, with a Wilcoxon signed-rank test, median gain, and the share of segments replaced | `src/core/evaluation/metrics.ts`, `stats.ts` |
| Propagation time from receipt to the first response carrying the event: median and p90 | `propagationStats`, `markRouteResponses` |
| Verification: precision, recall, false admission, and false rejection with Wilson intervals, against a count-only rule, compared with McNemar's test | `rules.ts`, `compareRules` |
| Closed pilot: warm-up reputations held fixed, separate development and test sets | `labeled-test.ts` |
| Sensitivity of each parameter on the development set | `sensitivityAnalysis` |
| Controlled replays, tagged and removable | `scenarios.ts`; expected outcomes are tested in `src/server/flows.test.ts` |
| Response-time targets | `scripts/benchmark.ts` |

## Choices the manuscript leaves open

- **Parameter values.** θ_pub = 0.70 lets two new contributors a few minutes apart publish while one alone can't. θ_block = 0.92 sits above any single source, so no road closes on one person or one reading. λ = 1. The reasons are in `policy.ts`; all are provisional until the development set.
- **Delays and full vehicles** add minutes instead of multiplying, because a reported delay is a time offset. This equals the edge formula with αₖ·w₀ set to the reported minutes.
- **Rainfall forecast.** The study excludes private weather services, so Open-Meteo is off unless `KOMYUT_WEATHER=on`.

## API

| Method & path | Purpose |
|---|---|
| `GET /api/conditions` | Verified and pending events, effects, travel times, shared rides, official records |
| `GET /api/dataset` | The active dataset snapshot |
| `POST /api/reports`, `DELETE /api/reports/:id` | Report, confirm, or clear; withdraw |
| `POST /api/events/:id/flag` | Flag misuse |
| `GET`, `DELETE /api/me`; `/api/me/{identity,consent,export}` | Contributions, account deletion, consent, download |
| `POST /api/traces`; `POST`, `DELETE /api/rides` | Ride segments; share a ride or stop |
| `POST /api/interest` | Study sign-up, when open |
| `GET /api/health` | Status and missing settings; no secret values |
| `/api/lab/*` | Research console. Researcher allowlist, or `KOMYUT_LAB_KEY` when sign-in is off. Changes are logged. |

## Known limitations

- **Persistence.** The Postgres store loads the whole working set per request and serializes writes with an advisory lock. That fits a pilot of thousands of reports, not a city-wide service.
- **Spatial matching.** Events match at the stop level. Traced lines are drawn but not used for matching, so a closure affects edges at that stop, not parallel routes through nearby stops.
- **Distances.** Hop distances and fares use great-circle distance between consecutive stops. Flat fares on provincial routes stay as authored even when only their Metro Cebu part is ridden.
- **Street scene** on the home screen (`src/components/scene/`, Three.js) is decoration built in code. The street is invented and shows no data except the chosen destination on the sign. Pictures in `public/scene/` stand in for reduced motion, data saver, and slow phones.
- **Google traffic** is an optional picture on the live map (`src/lib/google-traffic.ts`). It is not evidence, is not stored, and never reaches the planner.
- **Hazard feeds.** No government live feed is connected. Access terms, Cebu coverage, and timestamp meaning must be confirmed first. Open-Meteo is a model forecast and is never treated as an observation.
- **Location and notifications** work only while the app is open. There is no background tracking and no push service.
