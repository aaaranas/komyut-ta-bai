# Dataset guide

The planner reads one dataset at a time: the copy in [`src/data/`](../src/data/), or a snapshot uploaded in the research console (`/lab` → Dataset). Uploads need no code change or redeploy.

## Workflow with QGIS

1. Get the current layers, from the console (**Download stops**, **Download routes**) or with `npm run dataset -- export layers`.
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
| `mode` | yes | `jeepney`, `mjeepney`, `mybus`, `cbrt`, `bus`, `vhire`, `ferry` |
| `stop_ids` | yes | Stops in travel order, separated by `;` |
| `fare_base` | yes | Pesos. A flat fare unless `fare_per_km` is set |
| `fare_per_km`, `fare_base_km`, `fare_discounted` | no | Distance fares, and the discounted fare |
| `duration_mins`, `headway_mins` | yes | End-to-end minutes, and minutes between vehicles |
| `first_trip`, `last_trip` | yes | `HH:MM`, 24-hour |
| `direction` | no | `one_way` (default) or `both_ways` |
| `headway_evidence` | no | `published` or `estimate`; leave empty when observed in the field |
| `schedule`, `departures` | no | JSON text for hours by day, or a published timetable |
| `source`, `source_tier`, `source_url`, `retrieved_date` | no | A tier 3 source alone is never enough to verify a route |
| `verification_status`, `verified_date` | no | As for stops |
| `line_source` | no | Written by exports: `stops` marks straight lines between stops. Clear it or set `traced` once the road is traced |

Never fill in a fare, headway, or stop that has no source. Leave the record `unverified` and note what is missing. Cebu BRT is supported as a mode but has no records yet, and the app says so.

## Bundled dataset

[`src/data/schema.ts`](../src/data/schema.ts) defines the authoring format. Edit `stops.ts`, `routes.ts`, or `transfers.ts`, then run `npm run validate` (`-- --verbose` lists every warning). Stops of different routes within 250 m are linked for walking automatically. Out-of-scope records are flagged, never deleted.

`src/data/experimental/cebu-city-jeepneys.ts` holds route descriptions from cebujeepneys.weebly.com. `npx tsx scripts/build-jeepney-data.ts` geocodes them into `src/data/generated/`. They are marked **unverified** throughout the app until field-checked.
