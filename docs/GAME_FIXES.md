# Game review fixes

These are local fixes for the nine findings from the game review. Nothing has been pushed or deployed.

## Multiplayer privacy

CAH, Uno, Codenames, Hangman, Scribbl n' Draw, Who Said That and fAImily Feud now use a shared encrypted Realtime adapter. Public channel traffic contains public ECDH keys and AES-GCM ciphertext, never plaintext game payloads. Each recipient has a separate derived key. The sender projects a recipient-specific view before encrypting it:

- Uno sends the recipient's real hand and count-only placeholders for other hands and the draw pile.
- CAH sends only the recipient's hand; targeted deals are encrypted only for that player.
- Codenames sends unrevealed card types only to spymasters. Roles lock after team setup.
- Hangman sends guessers only the word's spaces and already guessed letters, then reveals the word at round end. The picker retains their word.
- Scribbl n' Draw sends word options/current words only to the drawer until reveal.
- Who Said That uses opaque random answer IDs. Submission, own-answer and recovery messages are encrypted for their intended recipients.
- fAImily Feud masks unrevealed answers in both the board and question data.

Keys persist in tab session storage for refresh recovery. Peer public keys are pinned on first contact. Packets authenticate routing context, reject replayed IDs, and run in sender order. Guest commands go to the host; commands with forged sender IDs are rejected. Guests wait for the host to acknowledge their key before sending initial recovery requests. Final queued messages drain before the socket closes during navigation.

**Trust limit:** these games still run authoritative logic in the playing host's browser, so that host can inspect private state. Existing rooms have no account-backed player identity: first key exchange trusts the room roster, and this does not protect against an attacker impersonating an identity at first contact. The adapter prevents passive participants from inspecting others' messages and rejects replacement keys after pinning. Full malicious-host protection would require moving each game's engine to a server, as Guess Betrayal already does. All players must reload to use the new protocol; there is no plaintext fallback for older clients.

## Other corrections

- fAImily Feud excludes `currentPlayerId` from shared snapshots and preserves the recipient's local ID when applying a recovery snapshot.
- Multiplayer Chess, Checkers, Connect Four and Noughts & Crosses save per-room/per-game snapshots. The host restores after refresh; guests request the host snapshot before moves are enabled. Explicit fresh starts and exits clear saved state. This covers refresh/reconnect in the original tab, not a new device or cleared session storage.
- Chess resolves remote input against legal moves and applies the canonical result, ignoring forged castling/en-passant flags. Checkers verifies piece ownership, forced jumps and the complete capture path.
- Would You Rather treats tied votes as no majority and awards neither side points. Results are scored once.
- Make It Meme rejects self-votes, repeated/late votes, missing targets and captions, and scores results once.
- Sudoku removes a clue only if the remaining puzzle has exactly one solution. Difficulty retains the existing target clue counts; a puzzle may retain additional clues to preserve uniqueness.
- Guess Betrayal validates a new run against the current `rooms.host_player_id`, allowing a replacement lobby host to start another game. It still does not transfer an active game to a different host.

## Files

- `src/lib/privateMessages.ts`, `privateChannel.ts`, `privateGameChannel.ts`, `gamePrivacy.ts`: encryption, delivery and projections.
- `src/hooks/useCAHSync.ts`, `useUnoSync.ts`, `useCodenamesSync.ts`, `useHangmanSync.ts`, `usePictionarySync.ts`, `useWhoSaidThatSync.ts`, `useFamilyFeudSync.ts`: private transport integration.
- `src/lib/boardSession.ts`, `src/hooks/useBoardGameSync.ts`, the four multiplayer board components, and `src/pages/LobbyNew.tsx`: recovery and fresh-match handling.
- `src/games/chess/chessLogic.ts`, `src/games/checkers/checkersLogic.ts`: extracted rules and remote-move validation.
- `src/games/codenames/codenamesStore.ts`, `family-feud/familyFeudStore.ts`, `meme/memeStore.ts`, `wyr/wyrStore.ts`, `wyr/components/WYRResults.tsx`, `who-said-that/whoSaidThatStore.ts`: store/rule fixes.
- `src/games/sudoku/Sudoku.tsx`, `sudokuLogic.ts`: unique puzzle generation.
- `server/guessBetrayalService.ts`, `api/guess-betrayal.ts`: current-host lookup for new Guess Betrayal runs.
- `tests/gameFixes.test.ts`, `whoSaidThatStore.test.ts`, `guessBetrayal.test.ts`, `package.json`: regressions and test command.

## Verification boundaries

Tests exercise real Web Crypto over three simulated Realtime channels, per-recipient projections, reconnects, spoofed sender IDs, replay rejection and final-message delivery. Rules tests cover legal/illegal moves, unique puzzles, tied scoring, vote rejection, local identity and Guess Betrayal host migration. They do not replace hosted Supabase/browser end-to-end verification.

The Guess Betrayal schema was subsequently applied and database permissions tested on 2026-12-14; production credentials were confirmed already present. See `GUESS_BETRAYAL.md`. Activation also exposed an unbundled Node ESM import failure, now covered by `tests/guessBetrayalRuntime.test.mjs` and explicit `.js` server imports. The other game fixes add no remote schema or package dependency.
