# Running the pilot

## Before opening it to anyone

1. **Database.** Create a PostgreSQL database (e.g. Neon). Run `DIRECT_URL=… npm run db:migrate:deploy`, now and after every update that adds a folder to `prisma/migrations`. Deploy the code only after the migration has run.
2. **Google sign-in.** Create an OAuth client (Web application) with the redirect URI `https://<your-domain>/api/auth/callback/google`.
3. **Environment variables.** Set `KOMYUT_PSEUDONYM_SALT` (never change it afterwards: that detaches every account from its reports), `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `KOMYUT_RESEARCHER_EMAILS`, `DATABASE_URL`, and `KOMYUT_DELETE_DATA_AFTER`. Leave `KOMYUT_DEMO` unset.
4. **Two-factor.** Turn on 2-Step Verification for each Google account in `KOMYUT_RESEARCHER_EMAILS`, and for the hosting and database accounts. The app can't check this.
5. **Health check.** `GET /api/health` should say `"ready_for_study": true`. Otherwise `warnings` says what is missing.
6. **Routes.** Add them in `/lab/routes` or from QGIS ([DATASET.md](DATASET.md)), after the database is set up; without any, no trip can be planned.
7. **Response times.** `npm run bench -- --url <preview address>` checks the study's targets with 100 simulated phones. Use a preview deployment, not one people are using.
8. **Real phones.** On an Android phone and an iPhone: plan a trip, sign in, report, start a trip, lock and unlock the screen, end it, and delete the account.

`/interest` stays closed until `KOMYUT_INTEREST=on`. Open it only after ethics clearance.

## Google traffic (optional)

The live map can show Google's current road traffic. Without a key the option is hidden.

1. In [Google Cloud Console](https://console.cloud.google.com), open the project and turn on billing. Google requires it.
2. APIs & Services → Library → **Map Tiles API** → Enable.
3. APIs & Services → Credentials → Create credentials → **API key**. Under *Application restrictions* choose **Websites** and add `https://<your-domain>/*`. Under *API restrictions* choose **Map Tiles API** only. The key is visible to anyone who opens the map, so these limits are what protect it.
4. Check the current price and free allowance, set a daily quota for the Map Tiles API, and add a budget alert. A quota stops requests; an alert only sends an email.
5. Set `NEXT_PUBLIC_GOOGLE_MAPS_KEY` in the hosting environment and redeploy.

The tiles are pictures. Google's terms don't allow storing them or extracting data from them, so traffic never reaches the planner, the reports, or the evaluation.

## Labeled-report test

1. Testers sign in once. In `/lab` → Accounts, add each as *scripted reliable* or *scripted unreliable*. From then on their reports are test reports: never public, and scored apart.
2. Testers follow their script and enter each report's reference, e.g. `T-001`.
3. Import the truth list in `/lab` → Evaluation as `ref,label,split`. Warm-up reports build reputations, which are then held fixed. `dev` is for choosing parameters, `test` for the final result. A label can't move between sets.
4. Choose parameters on the development set with the sensitivity table, change them in `src/core/sensing/policy.ts`, and only then look at the test set.

## Every day during the pilot

- `/lab` → Accounts lists flagged accounts and bursts of similar reports. Suspending stops new contributions. Confidence scoring still decides about the events themselves.
- The same tab lists routes that several riders left, to re-check in the field.
- Every researcher action is logged there.

## Backups

- Use the database provider's point-in-time restore, and take a copy each week: `pg_dump "$DIRECT_URL" --format=custom --file=komyut-$(date +%F).dump`.
- Test a restore into an empty database before the pilot: `pg_restore --dbname="$EMPTY_DATABASE_URL" komyut-….dump`.
- Backups hold participants' data. Encrypt them, and delete them on the same schedule as the database.

## Closing the study

From the date in `KOMYUT_DELETE_DATA_AFTER`, contributor data is erased the next time the app writes to its store. Export the CSVs first. Then delete the interest sign-ups in `/lab` → Sign-ups, and the backups.
