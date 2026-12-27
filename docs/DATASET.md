# Dataset guide

The planner reads one dataset at a time: the copy in [`src/data/`](../src/data/), or a snapshot uploaded in the research console (`/lab` → Dataset). Uploads need no code change or redeploy.

## Making a route on the map

Open `/lab` → **Make and edit routes** (`/lab/routes`). It needs the same access as the rest of the console.

1. Choose the type of ride and enter the route number and the fare: one price, or a minimum fare plus a rate per kilometre.
2. Add the stops in travel order. Tap the map to pin a new one, or a white dot to use one that exists. From far out, a tap zooms in first. You can also paste coordinates or a full map link. A pin is named after its street unless you type a name; check that name, because commuters search by it.
3. The line follows the road between the stops. If it takes the wrong street, tap the line there and drag the square onto the right one. Pins can be dragged too.
4. Enter the hours, minutes between vehicles, and trip time, and where they come from. Tick the field check only after checking it.
5. **Save route**. It is used for trips right away. **Make the return trip** then starts the other direction with the same details.

Each save or deletion stores a new snapshot, so an earlier one can be activated again under Dataset. A frozen dataset can't be changed. The unfinished route is kept on the device until it is saved or discarded.

The line comes from [OSRM](https://project-osrm.org) over OpenStreetMap roads, for a car. It doesn't know jeepney routes, so check it against the real one. The server sends OSRM only the coordinates of the points. Its public server is for light use; set `KOMYUT_ROAD_ROUTER_URL` to use another. Ferries keep straight links.

**See this spot in Google Maps** opens a pin there for comparison. Google restricts tracing from its maps, so don't copy a whole route's stops from it: pin on the app's map or use positions logged in the field, and record that as the source.

## Workflow with QGIS

1. Get the current layers, from the console (**Download stops**, **Download routes**) or with `npm run dataset -- export layers`. While there are no routes, the routes layer is empty: make a new line layer with the attributes [below](#routes-layer-lines).
2. Open them in QGIS and edit. Trace routes along the road and place stops where vehicles actually stop.
3. Export each layer as **GeoJSON** in **EPSG:4326 (WGS 84)**.
4. Check without uploading: `npm run dataset -- check --stops stops.geojson --routes routes.geojson`.
5. In the console choose the files, then **Check and store**. Errors refuse the upload. Warnings are listed and don't block it.
6. **Activate** the snapshot. Open apps pick it up on their next refresh.
7. Before the final evaluation, **Freeze** it, so no other snapshot can be activated by accident.

*Update and add* replaces records with the same id and keeps the rest. *Replace everything* needs both layers and drops what is not in them. Each snapshot keeps its file names, SHA-256 hashes, and validation report.

## Stops layer (points)

| Attribute | Required | Meaning |
|---|---|---|
| `stop_id` | yes | Unique and permanent; reports refer to it |
| `name`, `municipality` | yes | The municipality decides whether the stop is in Metro Cebu |
| `stop_type` | no | See `StopType` in `src/core/transit/types.ts`; default `street_stop` |
| `source`, `source_tier`, `retrieved_date` | no | Where the record came from; tier 1, 2, or 3 |
| `verification_status`, `verified_date` | no | `verified` only after checking it; anything else counts as unverified |
| `field_lat`, `field_lng` | no | Position measured in the field; compared with the mapped point |

## Routes layer (lines)

Each direction is its own feature unless `direction` is `both_ways`.

| Attribute | Required | Meaning |
|---|---|---|
| `route_id`, `name`, `operator` | yes | |
| `route_number` | no | What the sign on the vehicle says, e.g. `01K` |
| `mode` | yes | `jeepney`, `mjeepney`, `mybus`, `cbrt`, `bus`, `vhire`, `ferry` |
| `stop_ids` | yes | Stops in travel order, separated by `;` |
| `fare_base` | yes | Pesos. A flat fare unless `fare_per_km` is set |
| `fare_per_km`, `fare_base_km`, `fare_discounted` | no | Distance fares, and the discounted fare |
| `stop_km` | no | The operator's distance of each stop from the first, in km, separated by `;`, starting at 0. Fares then use these instead of map distance |
| `duration_mins`, `headway_mins` | yes | End-to-end minutes, and minutes between vehicles |
| `first_trip`, `last_trip` | yes | `HH:MM`, 24-hour |
| `direction` | no | `one_way` (default) or `both_ways` |
| `headway_evidence` | no | `published`, `observed`, or `estimate`. Empty counts as published for a verified route, and as an estimate otherwise |
| `schedule`, `departures` | no | JSON text for hours by day, or a published timetable |
| `source`, `source_tier`, `source_url`, `retrieved_date` | no | A tier 3 source alone is never enough to verify a route |
| `verification_status`, `verified_date` | no | As for stops |
| `line_source` | no | Written by exports: `stops` marks straight lines between stops. Clear it or set `traced` once the road is traced |

Never fill in a fare, headway, or stop that has no source. Leave the record `unverified` and note what is missing. The Cebu BRT records follow this: names, order, hours, and fares come from the official posters, and the rest is marked as an estimate.

## Bundled dataset

[`src/data/schema.ts`](../src/data/schema.ts) defines the authoring format. Edit `stops.ts`, `routes.ts`, or `transfers.ts` (Cebu BRT is in `cebu-brt.ts`, MyBus in `mybus.ts`), then run `npm run validate` (`-- --verbose` lists every warning). Stops of different routes within 250 m are linked for walking automatically, and so is a stop on no route to one that is. Out-of-scope records are flagged, never deleted.

The stops come from earlier field work, OpenStreetMap place names, and approximate positions. Ids starting with `cj-` were geocoded by name only: check them on a map before using them in a route.

### Cebu BRT

`cebu-brt.ts` holds the CIBUS route in both directions, transcribed from the route map and fare tables on the project's Facebook page. `cebu-brt.test.ts` checks all 324 printed fares. Both routes stay `unverified` until these are confirmed:

- **Stop positions**, set along the road from the distances the fares imply and nearby landmarks. Check NUSTAR first: its fares put it 0.55 km from Il Corso, about half the distance to the resort.
- **The streets between stops**, traced with OSRM.
- **Minutes between buses (50) and trip time (40)**, from March 2026 press reports.

### MyBus

`mybus.ts` holds Routes 1, 1B, 2, 3, and 4 in both directions and the free SM Seaside – Labangon loop, transcribed from the operator's daily schedule posters: stop names and order, fares, and every departure time. `mybus.test.ts` checks the fares, stop counts, and trip counts, and that every stop is within 20 m of the road of each route that uses it. All stay `unverified` until these are confirmed:

- **Stop positions**, from OpenStreetMap bus stops and named places in [Overture Maps](https://overturemaps.org) (release 2026-12-16), moved onto the road. Check the ones marked `estimated` first: Dr. Uy, Carmen, Linao, V. Rama, Subangdaku Flyover, Ngohiong Express, and the airport departure curb.
- **The streets between stops**, traced with OSRM. Leaving SM Seaside toward the port, Route 1 makes a U-turn on the coastal road because the map bans the left turn out of F. Vestil Street.
- **Trip time**, assumed at 15 km/h.
- **Parkmall on Route 1 toward SM Seaside**: the poster marks it with an asterisk it doesn't explain and leaves it out of that direction's title, so the route skips it.

### Adding a route in code

Each route is one object in the `routes` list of `src/data/routes.ts`. Replace every value below with what you recorded:

```ts
{
  id: "my-route-outbound",          // permanent; reports refer to it
  name: "Jeepney 00X First stop – Last stop",
  mode: "jeepney",
  operator: "Operator name",
  direction: "one_way",             // add a second record for the return trip
  stops: [
    { stop_id: "first-stop-id", sequence: 1 },
    { stop_id: "last-stop-id", sequence: 2 },
  ],
  fare: { base_fare: 0, per_km: 0 }, // or { base_fare: 0, flat: true }
  duration_mins: 0,
  frequency_mins: 0,
  first_trip: "05:00",
  last_trip: "21:00",
  verified_date: "2026-01-01",
  source: "Field ride",
  source_tier: 1,
  // unverified: true,              // until it is checked in the field
},
```

Then run `npm run validate`. A route whose stops are missing or whose times are wrong is refused.
