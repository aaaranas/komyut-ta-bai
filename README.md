# Komyut ta Bai

A multimodal transit planner for Metro Cebu with a participatory sensing layer.

Komyut ta Bai plans trips on Metro Cebu's public transportation, using a curated dataset and a graph-based planner. Commuters report **delays, flooding, full vehicles, and road problems**. A report is pending until enough independent evidence agrees; then it is verified and changes routes in proportion to its confidence.

It is the software artifact for the thesis *“Komyut ta Bai: A Participatory Sensing Framework for Real-Time Transit Data Enrichment in Cebu’s Informal Public Transportation Network”* (UP Cebu).

| Document | For |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How each research objective and formula maps to code |
| [docs/DATASET.md](docs/DATASET.md) | Adding routes and stops, on the map or with QGIS |
| [docs/OPERATIONS.md](docs/OPERATIONS.md) | Setting up and running the pilot, backups, closing the study |

> **Scope: Metro Cebu** — the cities of Carcar, Cebu, Danao, Lapu-Lapu, Mandaue, Naga, and Talisay, and the municipalities of Compostela, Consolacion, Cordova, Liloan, Minglanilla, and San Fernando. A route that leaves the area is planned only between its Metro Cebu stops. Out-of-scope records are flagged, not deleted (`npm run validate` reports them).

## Features

**For commuters**

- **Plan** — fastest, fewest transfers, and lowest fare side by side, with filters for vehicles and transfers. No account needed. Saved trips show verified problems at a glance.
- **Trip** — "I'm on this ride", alerts on the way, a reroute prompt (switch or keep), and a one-tap check-in at the end. A visible indicator shows when location is on, with one tap to stop it.
- **Map** — every mode, verified and pending alerts, and vehicles riders chose to share, shown at their nearest stop. One tap shows your own phone as a blue dot that moves with you; only you can see it.
- **Report** — four types, a few taps, withdrawable. Needs Google sign-in; others see only a random nickname.
- **Alerts** — verified, pending, and official look different. Each explains why it has its confidence. Filters: all, near me, on my routes, official.
- **Me** — five sharing switches (all off to start), text size, data download, and account deletion. Consent text is in English and Cebuano.

**For the study**

- **Verification** — `C = 1 − ∏(1 − Rᵢ·e^(−Δtᵢ/τₖ))` with beta reputation per person. Verified at θ_pub, expired below θ_exp, closed to routing only at θ_block. Values live in [`policy.ts`](src/core/sensing/policy.ts) and are provisional until the development set.
- **Travel times** — worked out on the phone and trimmed at both ends. Medians by time of day replace the baseline once 3 rides from 2 people support them.
- **Official records** — no live government feed is connected. Records entered by hand are labeled "Official (manual)".
- **Route maker** (`/lab/routes`, researchers only) — pin stops on a map, and the line follows the road between them.
- **Research console** (`/lab`) — dataset import and snapshots, account review, pilot testers, labels, field rides, rule comparison, sensitivity analysis, CSV exports, an action log, and replay scenarios.

**Not there yet:** the only routes are **Cebu BRT** and **MyBus**, with stop positions and trip times still to confirm ([Cebu BRT](docs/DATASET.md#cebu-brt), [MyBus](docs/DATASET.md#mybus)). Jeepney, provincial bus, and other routes are [added by hand](docs/DATASET.md). Notifications arrive only while the app is open.

## Tech stack

- [Next.js 16](https://nextjs.org) (App Router) + TypeScript + [Tailwind CSS 4](https://tailwindcss.com)
- [MapLibre GL](https://maplibre.org) with OpenStreetMap raster tiles
- [Serwist](https://serwist.pages.dev) service worker (installable on Android). The app needs a connection and says so when there is none.
- Route handlers for the sensing API. Persistence: PostgreSQL through [Prisma](https://www.prisma.io) when `DATABASE_URL` is set (e.g. [Neon](https://neon.tech)), otherwise a JSON file store for local development
- [Auth.js](https://authjs.dev) with Google sign-in

## Running locally

```bash
npm install
npm run dev        # http://localhost:3000
```

| Command | What it does |
|---|---|
| `npm test` | Unit tests for the planner, verification, scoring, and traces (`node:test`) |
| `npm run validate` | Dataset integrity checks |
| `npm run lint` | ESLint |
| `npm run typecheck` | Route type generation + `tsc` |
| `npm run e2e` | Browser smoke tests at phone size (after a build) |
| `npm run bench` | Route query times; add `-- --url …` to load-test a server |
| `npm run dataset` | Export the dataset as GeoJSON, or check QGIS layers |
| `npm run build && npm start` | Production build (the service worker is only active here) |

### Environment

Every variable is optional locally — with none set, the app runs in **dev mode** (device pseudonyms, no sign-in) on the JSON store. [`.env.example`](.env.example) documents each one.

| Variable | Purpose |
|---|---|
| `KOMYUT_PSEUDONYM_SALT` | Salt for pseudonyms and identity hashes. **Required on any shared deployment**; keep it stable. |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `AUTH_SECRET` | Google sign-in. All three turn it on; otherwise dev mode. |
| `KOMYUT_RESEARCHER_EMAILS` | Comma-separated emails allowed into `/lab` when sign-in is on. |
| `KOMYUT_LAB_KEY` | Shared `/lab` key when sign-in is off. In production the console stays closed without one or the other. |
| `DATABASE_URL`, `DIRECT_URL` | PostgreSQL (pooled) and the direct URL used by migrations. Unset → JSON store. |
| `KOMYUT_DATA_DIR` | JSON store directory (default `./.data`). |
| `KOMYUT_DELETE_DATA_AFTER` | Date from which contributor data and accounts are erased. |
| `KOMYUT_INTEREST` | `on` opens the sign-up page at `/interest`. |
| `KOMYUT_DEMO` | `on` allows replay scenarios in production. |
| `NEXT_PUBLIC_GOOGLE_MAPS_KEY` | Adds the Google "Traffic" view to the map ([setup](docs/OPERATIONS.md#google-traffic-optional)). Display only; it never changes a route. Read at build time. |
| `KOMYUT_WEATHER` | `on` adds the Open-Meteo forecast (outside the study's scope, so off by default). It never closes a road. |
| `KOMYUT_ROAD_ROUTER_URL` | OSRM server for the route maker. Unset → OSRM's public server. |
| `KOMYUT_ENABLE_PHILSENSORS`, `PHILSENSORS_API_KEY` | PhilSensors adapter stub (always "not connected" for now). |

| Database command | What it does |
|---|---|
| `npm run db:migrate:deploy` | Applies `prisma/migrations` to the database in `DIRECT_URL`/`DATABASE_URL` |
| `npm run db:import-json -- [--dry-run] [--file path]` | One-time copy of the JSON store into Postgres (the file is left untouched) |

`npm install` runs `prisma generate`. Set `TEST_DATABASE_URL` to a **disposable** database to also run the store contract tests against Postgres.

## Deploying (Vercel + Neon, free tiers)

Live: **https://komyut-ta-bai-cebu.vercel.app** (the Vercel project is linked to this repository and deploys `main`; other branches get preview deployments). With no environment variables set it runs in dev mode on a temporary file store, so reports reset whenever the server restarts. To turn on the full setup:

1. **Database.** Create a Neon project. Copy the pooled connection string (`DATABASE_URL`) and the direct one (`DIRECT_URL`). From your machine, run `DIRECT_URL=… npm run db:migrate:deploy` once to create the tables (and again whenever a new migration is added). To bring over local data: `DATABASE_URL=… npm run db:import-json`.
2. **Google sign-in.** In Google Cloud Console → APIs & Services → Credentials, create an OAuth client ID (Web application) with the redirect URIs `https://komyut-ta-bai-cebu.vercel.app/api/auth/callback/google` and, for local testing, `http://localhost:3000/api/auth/callback/google`. Configure the OAuth consent screen with your app name and support email. Preview deployments have their own URLs, so test sign-in on the production domain.
3. **Vercel.** In the existing project → Settings → Environment Variables (Production, and Preview if you want previews to work the same), set `KOMYUT_PSEUDONYM_SALT`, `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `KOMYUT_RESEARCHER_EMAILS`, `DATABASE_URL`, and `DIRECT_URL`, then redeploy. The research console (`/lab`) shows "Storage: postgres" once the database is in use.
4. **Check.** Follow the list in [docs/OPERATIONS.md](docs/OPERATIONS.md), which also covers the remaining settings, two-factor, and backups.

## Project layout

```
src/core/            framework-free domain logic (unit-tested)
  transit/           model, dataset normalization, fares, service windows, time, Metro Cebu scope
  planner/           graph, live-conditions overlay, time-dependent Dijkstra
  sensing/           reports, policy, reputation, event derivation, effects, traces
  hazards/           official sources, interpretation, Open-Meteo rainfall (PAGASA levels)
  evaluation/        metrics, statistics (Wilson, McNemar, Wilcoxon), decision rules, CSV, replay scenarios
  snapshot.ts        API contract for live conditions
src/server/          JSON and Postgres stores, identity, access control, weather, services behind the API
src/auth.ts          Auth.js (Google) configuration
src/app/api/         route handlers (conditions, reports, me, traces, hazards, lab, auth)
src/app/             pages: plan, trip, map, routes, report, alerts, me, interest, about, lab
src/components/      UI grouped by feature
src/data/            the curated dataset (authoring format in schema.ts)
prisma/              schema and migrations (PostgreSQL)
scripts/             data checks, benchmark, JSON → Postgres import
e2e/                 browser smoke tests
```

## Contributing data

See [docs/DATASET.md](docs/DATASET.md).
