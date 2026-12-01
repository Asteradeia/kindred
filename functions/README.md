# Kindred Firebase Functions

## `getProfileFollowCounts`

This authenticated callable returns exactly `followersCount` and `followingCount` for a complete creator profile. It uses Firestore aggregation queries through the Admin SDK, so it never returns follower documents or usernames and does not create client-writable count fields.

The caller may read counts for a public profile, their own profile, or a private profile where their follow edge has status `following`. Missing, incomplete, and unauthorized private profiles use the same `not-found` response.

The function enforces App Check outside the Functions emulator, limits each authenticated UID to 30 calls per 60-second window, and caps function instances. The rate-limit collection is Admin-only under the current rules.

## Local emulator

The Functions emulator is configured on port 5001 and is included in `npm run test:integration`. It skips App Check enforcement in emulator mode so tests and local development do not need a production reCAPTCHA key.

## Production prerequisites (not performed here)

- Configure a reCAPTCHA v3 site key in Firebase App Check and set `NEXT_PUBLIC_FIREBASE_APPCHECK_SITE_KEY` for the web app.
- Register the deployed web app with App Check before enabling this callable in production.
- Deploy the Functions source and Firestore composite index when explicitly authorized. This repository change does not deploy Functions, indexes, or rules.
- Cloud Functions deployment requires a Firebase project on the Blaze plan and the required Google Cloud APIs/service accounts.
