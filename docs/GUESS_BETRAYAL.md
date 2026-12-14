# Guess Betrayal

Everyone pretends to be one player. Can you spot their real answer?

With at least three players, rotate the spotlight through the fixed starting roster. The spotlight secretly answers the prompt truthfully; everyone else writes a plausible answer in their voice. The spotlight can reroll once, before any answer arrives. Answers lock on submission. There are 50 seconds to answer.

The server shuffles the submitted answers once. Everyone except the spotlight votes for one real answer within 65 seconds. Own bluffs are disabled. The spotlight watches and earns no points. Votes stay hidden until reveal. Correct guesses earn one point; every vote attracted by a fake earns its author one point. There are no other bonuses. The ten-second reveal shows the truth, fake authors, each vote and each player's earned points.

Requested round counts round up to a multiple of the starting roster size. Each player gets the same number of scheduled spotlight turns. Voided rounds consume their slot rather than retrying. Missing spotlight truth or fewer than two bluffs voids a round without revealing answers or awarding points. Other missing bluffs are omitted. Missing votes earn nothing. Explicit departures take effect immediately; lost heartbeats have a 30-second reconnect grace. With fewer than three active players the game ends early, so equal completed turns cannot be guaranteed after departures.

## Server setup

Production status (2026-12-14): the schema below was applied through the SQL editor to Game Night Creation (`phprmiqxuawiukmgvspu`). Verified RLS enabled, no `anon`/`authenticated` read access, and successful server-role insert/read/revision update in a rolled-back transaction. Production Vercel already has `SUPABASE_SERVICE_ROLE_KEY` and a matching `SUPABASE_URL`; no credential change was needed. The security advisor reports zero errors; its five existing warnings concern `public.rooms`.

1. Apply `supabase/migrations/20261214_guess_betrayal_private.sql` to the app's Supabase database.
2. Set `SUPABASE_URL` (or the existing `VITE_SUPABASE_URL`) and server-only `SUPABASE_SERVICE_ROLE_KEY` in the API environment. Never prefix the service key with `VITE_`.
3. Serve the Vite app and the Vercel Node API together, for example with `vercel dev`. Plain `vite` / `vite preview` cannot serve this API. No new dependency is required.

The database table denies all browser access. The API alone reads private answers, authors and votes; even the playing host receives a redacted view. A database revision compare-and-swap serializes competing requests across API processes. State and phase guards prevent double scoring. Saved answer IDs, order, submissions, votes, timers and session hashes survive browser refresh and server process restarts. One-second private snapshot polling replaces Guess Betrayal's public Realtime broadcasts; the other games retain their existing sync.

Each tab keeps a random 256-bit capability in session storage; only its hash is stored on the server. Refresh the original tab to reconnect. Copying a public player ID does not grant access to an already registered session. Clearing session storage loses that capability. The existing accountless lobby has no authenticated membership/host identity: first session registration follows its trust model. This is not account-backed identity verification. New runs validate the host against `rooms.host_player_id`, so a replacement lobby host can start another game. Active-game host transfers and mid-game roster additions are not implemented.

The API checks round and prompt versions, phase, roster inclusion, capability, deadlines, vote target and self-voting. Private state is never broadcast. Public views use explicit allowlists; answer authors and truth flags appear only at reveal, except each player's own submission. Void and game-over snapshots do not disclose unrevealed answers. The server advances expired phases on the next request, without relying on a host browser timer. If all clients disconnect, no work runs until a request resumes.

The host's Lobby button closes its local run; the next Guess Betrayal launch starts a new run in the same room. The private row is reused, not appended. Abandoned room rows should be deleted after an appropriate retention period (for example 24 hours); cleanup is not scheduled by this change.

## Validation

`npm test` includes the existing Who Said That tests and Guess Betrayal's engine, three-session service, concurrency, recovery and rendered-role-screen tests. The service tests use a serialized in-memory repository with the same revision contract as the database adapter. `test:guess-betrayal-api` also compiles and imports the unbundled Node ESM server output and verifies the HTTP handler reaches its mocked database adapter. This catches server imports without `.js` extensions, which bundled tests and the Vite build miss. Run `npm run build` and `npm run typecheck:guess-betrayal` before deployment. A live multi-browser game is still not covered by these tests.

## Changed files

- `src/games/guess-betrayal/guessBetrayalStore.ts`: redacted view store.
- `src/games/guess-betrayal/GuessBetrayalGameWrapper.tsx`: private sync, actions, help and phase routing.
- `src/games/guess-betrayal/components/GBAnswering.tsx`, `GBGuessing.tsx`, `GBResults.tsx`, `GBGameOver.tsx`: role-specific UI and reveal.
- `src/hooks/useGuessBetrayalSync.ts`: private per-player synchronization and reconnect.
- `src/pages/LobbyNew.tsx`, `src/store/lobbyStore.ts`: Guess Betrayal description, fair rotation explanation and three-player minimum only.
- `server/guessBetrayal.ts`, `server/guessBetrayalService.ts`: authoritative rules, redaction, session validation and atomic persistence contract.
- `api/guess-betrayal.ts`: server-only database adapter and HTTP endpoint.
- `supabase/migrations/20261214_guess_betrayal_private.sql`: private game storage and access restrictions.
- `tests/guessBetrayal.test.ts`, `package.json`: new tests and server typecheck command.
- `docs/GUESS_BETRAYAL.md`: rules, setup and limitations.

The original redesign left other games unchanged. Subsequent review fixes to those games are documented in `GAME_FIXES.md`.
