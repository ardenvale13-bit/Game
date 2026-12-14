import test from 'node:test';
import assert from 'node:assert/strict';
import { beginVoting, command, createGame, reveal, tick, viewFor } from '../server/guessBetrayal';
import type { Game, Identity } from '../server/guessBetrayal';
import { handleRequest } from '../server/guessBetrayalService';
import type { Repository, Request, Row } from '../server/guessBetrayalService';
import React, { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import useGuessBetrayalStore from '../src/games/guess-betrayal/guessBetrayalStore';
import GBAnswering from '../src/games/guess-betrayal/components/GBAnswering';
import GBGuessing from '../src/games/guess-betrayal/components/GBGuessing';
import GBResults from '../src/games/guess-betrayal/components/GBResults';

const memory = new Map<string, string>();
Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => memory.set(key, value),
  removeItem: (key: string) => memory.delete(key),
} });
const { default: useLobbyStore } = await import('../src/store/lobbyStore');

const roster: Identity[] = ['a', 'b', 'c'].map((id, i) => ({ id, name: id.toUpperCase(), avatarId: id, avatarFilename: `${id}.png`, isHost: i === 0 }));
function game(n = 3, rounds = 3) {
  const players = n === 3 ? roster : [...roster, { ...roster[0], id: 'd', name: 'D', isHost: false }];
  const g = createGame(players, 'a', rounds, 'personal', 0);
  players.forEach(p => { g.sessions[p.id] = 'secret'; });
  tick(g, 0);
  return g;
}
function fill(g: Game) {
  for (const p of g.players) assert.equal(command(g, p.id, { type: 'answer', text: `answer-${p.id}` }, 1), true);
}
function heartbeat(g: Game, now: number) { g.players.forEach(p => { p.lastSeen = now; }); }

test('three players can start Guess Betrayal; Who Said That lobby requirement stays three', () => {
  useLobbyStore.getState().leaveLobby();
  roster.forEach(p => useLobbyStore.getState().addPlayer(p));
  useLobbyStore.getState().setCurrentPlayer('a');
  useLobbyStore.getState().selectGame('guess-betrayal');
  assert.equal(useLobbyStore.getState().canStartGame(), true);
  useLobbyStore.getState().selectGame('who-said-that');
  assert.equal(useLobbyStore.getState().canStartGame(), true);
  assert.equal(game().phase, 'answering');
  assert.throws(() => createGame(roster.slice(0, 2), 'a', 3, 'personal', 0));
});
test('one real answer, correct and fooled votes, spotlight zero, idempotent scoring', () => {
  const g = game(); fill(g);
  assert.equal(g.phase, 'guessing');
  const real = g.answers.find(a => a.playerId === 'a')!;
  const fakeB = g.answers.find(a => a.playerId === 'b')!;
  assert.equal(command(g, 'a', { type: 'vote', answerId: fakeB.id }, 2), false);
  assert.equal(command(g, 'b', { type: 'vote', answerId: fakeB.id }, 2), false);
  assert.equal(command(g, 'b', { type: 'vote', answerId: 'missing' }, 2), false);
  assert.equal(command(g, 'b', { type: 'vote', answerId: real.id }, 2), true);
  assert.equal(command(g, 'b', { type: 'vote', answerId: real.id }, 2), false);
  assert.equal(command(g, 'c', { type: 'vote', answerId: fakeB.id }, 2), true);
  assert.equal(g.phase, 'results');
  assert.deepEqual(g.players.map(p => p.score), [0, 2, 0]);
  reveal(g, 3); tick(g, 3);
  assert.deepEqual(g.players.map(p => p.score), [0, 2, 0]);
  const result = viewFor(g, 'c', 3);
  assert.equal(result.votes.c, fakeB.id);
  assert.equal(result.shuffledAnswers.find(a => a.id === fakeB.id)?.playerId, 'b');
});
test('redacted views hide authors, truth, other submissions and votes including from host', () => {
  const g = game();
  command(g, 'b', { type: 'answer', text: 'secret-b' }, 1);
  const before = viewFor(g, 'a', 1);
  assert.ok(!JSON.stringify(before).includes('secret-b'));
  command(g, 'a', { type: 'answer', text: 'secret-a' }, 1);
  command(g, 'c', { type: 'answer', text: 'secret-c' }, 1);
  command(g, 'b', { type: 'vote', answerId: g.answers.find(a => a.playerId === 'a')!.id }, 2);
  for (const p of g.players) {
    const v = viewFor(g, p.id, 2);
    assert.ok(v.shuffledAnswers.every(a => !('playerId' in a) && !('isReal' in a)));
    assert.deepEqual(v.votes, {});
    assert.equal(v.players.find(x => x.id === 'b')!.hasGuessed, p.id === 'b');
    assert.equal(v.ownAnswerId, g.answers.find(a => a.playerId === p.id)!.id);
    assert.ok(!('sessions' in v));
  }
});
test('reroll is spotlight-only, once and only before any submission', () => {
  const g = game(); const version = g.promptVersion;
  assert.equal(command(g, 'b', { type: 'reroll' }, 1), false);
  assert.equal(command(g, 'a', { type: 'reroll' }, 1), true);
  assert.equal(g.promptVersion, version + 1);
  assert.equal(command(g, 'a', { type: 'reroll' }, 2), false);
  const h = game(); command(h, 'b', { type: 'answer', text: 'fake' }, 1);
  assert.equal(command(h, 'a', { type: 'reroll' }, 2), false);
});
test('spotlight timeout voids and advances without points', () => {
  const g = game();
  command(g, 'b', { type: 'answer', text: 'b' }, 1); command(g, 'c', { type: 'answer', text: 'c' }, 1);
  heartbeat(g, 50000); tick(g, 50000);
  assert.equal(g.phase, 'results'); assert.match(g.voidReason, /Spotlight did not answer/);
  assert.equal(g.answers.length, 0); assert.deepEqual(g.players.map(p => p.score), [0, 0, 0]);
  heartbeat(g, 60000); tick(g, 60000); assert.equal(g.spotlightId, 'b');
});
test('missing bluffs void; missing votes give no points; absent submissions are skipped', () => {
  const g = game(); command(g, 'a', { type: 'answer', text: 'truth' }, 1); command(g, 'b', { type: 'answer', text: 'fake' }, 1);
  heartbeat(g, 50000); tick(g, 50000);
  assert.match(g.voidReason, /Fewer than two bluffs/); assert.equal(g.answers.length, 0);
  const h = game(4);
  for (const id of ['a', 'b', 'c']) command(h, id, { type: 'answer', text: id }, 1);
  heartbeat(h, 50000); tick(h, 50000);
  assert.equal(h.phase, 'guessing'); assert.equal(h.answers.length, 3);
  heartbeat(h, 115000); tick(h, 115000);
  assert.equal(h.phase, 'results'); assert.ok(h.players.every(p => p.score === 0));
});
test('spotlight leaving before answering voids; too few players terminates rather than retrying', () => {
  const g = game(4); command(g, 'a', { type: 'leave' }, 1);
  assert.equal(g.phase, 'results'); assert.match(g.voidReason, /left without answering/);
  const h = game(); command(h, 'a', { type: 'leave' }, 1);
  assert.equal(h.phase, 'game-over'); assert.match(h.endReason, /Fewer than three/);
  assert.ok(h.players.every(p => p.score === 0));
  const j = game(4); j.players[0].lastSeen = -30000;
  tick(j, 1); assert.match(j.voidReason, /left without answering/);
});
test('rounds complete full fair spotlight rotations, including void rounds', () => {
  const g = game(3, 5); assert.equal(g.maxRounds, 6);
  const turns: string[] = [];
  let now = 1;
  while (g.phase !== 'game-over') {
    turns.push(g.spotlightId);
    beginVoting(g, now); // Missing truth voids this slot, never retries it.
    now += 10000; heartbeat(g, now); tick(g, now);
  }
  assert.deepEqual(turns, ['a', 'b', 'c', 'a', 'b', 'c']);
});
test('shuffle runs once and snapshots survive serialization/reconnect', () => {
  const g = game(); fill(g);
  const original = structuredClone(g.answers);
  beginVoting(g, 2); assert.deepEqual(g.answers, original);
  const reloaded: Game = JSON.parse(JSON.stringify(g));
  assert.deepEqual(viewFor(reloaded, 'b', 2), viewFor(g, 'b', 2));
  assert.equal(command(reloaded, 'b', { type: 'answer', text: 'duplicate' }, 3), false);
});

function memoryRepository(): Repository & { row: Row | null; host: string } {
  return {
    host: 'a',
    async hostId() { return this.host; },
    row: null,
    async read() { return structuredClone(this.row); },
    async insert(row) { if (this.row) return false; this.row = structuredClone(row); return true; },
    async replace(row, revision) { if (this.row?.revision !== revision) return false; this.row = structuredClone(row); return true; },
  };
}
test('three private sessions reconnect, reject impersonation/stale commands and serialize concurrent votes', async () => {
  const repo = memoryRepository();
  const runId = crypto.randomUUID();
  const request = (id: string, action: Request['action'], extra: Partial<Request> = {}) => handleRequest(repo, {
    roomCode: 'TEST', playerId: id, token: id.repeat(64), action, ...extra,
  }, 1);
  await request('a', 'join', { runId, roster, rounds: 3 });
  await request('b', 'join');
  let v = (await request('c', 'join')).view;
  assert.equal(v.phase, 'answering');
  const context = { gameId: v.gameId, round: v.currentRound, promptVersion: v.promptVersion };
  for (const id of ['a', 'b', 'c']) v = (await request(id, 'command', { ...context, command: { type: 'answer', text: `answer-${id}` } })).view;
  const bBefore = (await request('b', 'sync')).view;
  const bReconnect = (await request('b', 'join')).view;
  assert.deepEqual(bBefore, bReconnect);
  await assert.rejects(() => request('b', 'join', { token: 'e'.repeat(64) }), /private session/);
  const real = repo.row!.state.answers.find(a => a.playerId === 'a')!.id;
  const fake = bBefore.ownAnswerId;
  assert.equal((await request('b', 'command', { ...context, command: { type: 'vote', answerId: fake } })).accepted, false);
  assert.equal((await request('b', 'command', { ...context, round: 0, command: { type: 'vote', answerId: real } })).accepted, false);
  await Promise.all([
    request('b', 'command', { ...context, command: { type: 'vote', answerId: real } }),
    request('c', 'command', { ...context, command: { type: 'vote', answerId: fake } }),
  ]);
  assert.deepEqual(repo.row!.state.players.map(p => p.score), [0, 2, 0]);
  await request('c', 'command', { ...context, command: { type: 'vote', answerId: fake } });
  assert.deepEqual(repo.row!.state.players.map(p => p.score), [0, 2, 0]);
  const reconnectResult = (await request('b', 'join')).view;
  assert.equal(reconnectResult.phase, 'results'); assert.equal(reconnectResult.votes.c, fake);
});

test('a complete three-player game gives one spotlight turn each and retains a vote on refresh', async () => {
  const repo = memoryRepository();
  let now = 1;
  const call = (id: string, extra: Partial<Request> = {}) => handleRequest(repo, { roomCode: 'FULL', playerId: id, token: id.repeat(64), action: 'sync', ...extra }, now);
  await call('a', { action: 'join', runId: crypto.randomUUID(), roster, rounds: 3 });
  await call('b', { action: 'join' }); await call('c', { action: 'join' });
  const turns: string[] = [];
  for (let round = 1; round <= 3; round++) {
    const v = (await call('a')).view; turns.push(v.spotlightId);
    const context = { action: 'command' as const, gameId: v.gameId, round, promptVersion: v.promptVersion };
    for (const p of roster) await call(p.id, { ...context, command: { type: 'answer', text: `${p.id} round ${round}` } });
    const answer = repo.row!.state.answers.find(a => a.playerId === v.spotlightId)!;
    const voters = roster.filter(p => p.id !== v.spotlightId);
    await call(voters[0].id, { ...context, command: { type: 'vote', answerId: answer.id } });
    const reconnected = (await call(voters[0].id, { action: 'join' })).view;
    assert.equal(reconnected.ownVote, answer.id); assert.deepEqual(reconnected.votes, {});
    assert.equal((await call(voters[0].id, { ...context, command: { type: 'vote', answerId: answer.id } })).accepted, false);
    await call(voters[1].id, { ...context, command: { type: 'vote', answerId: answer.id } });
    now += 10000; await call('a');
  }
  assert.deepEqual(turns, ['a', 'b', 'c']);
  assert.equal(repo.row!.state.phase, 'game-over');
  assert.deepEqual(repo.row!.state.players.map(p => p.score), [2, 2, 2]);
  // The same room can start a fresh run without losing its host capability.
  const next = await call('a', { action: 'join', runId: crypto.randomUUID(), roster, rounds: 3 });
  assert.equal(next.view.phase, 'lobby'); assert.ok(next.view.players.every(p => p.score === 0));
});
test('server rejects an answer from a stale rerolled prompt and unregistered sessions', async () => {
  const repo = memoryRepository(); const runId = crypto.randomUUID();
  const call = (id: string, extra: Partial<Request>) => handleRequest(repo, { roomCode: 'TEST', playerId: id, token: id.repeat(64), action: 'join', ...extra }, 1);
  await call('a', { runId, roster, rounds: 3 });
  await assert.rejects(() => call('b', { action: 'sync' }), /not registered/);
  await call('b', {}); const v = (await call('c', {})).view;
  const context = { gameId: v.gameId, round: v.currentRound, promptVersion: v.promptVersion, action: 'command' as const };
  await call('a', { ...context, command: { type: 'reroll' } });
  assert.equal((await call('b', { ...context, command: { type: 'answer', text: 'stale draft' } })).accepted, false);
});

test('Guess Betrayal uses the current room host after lobby migration', async () => {
  const repo = memoryRepository();
  const call = (id: string, extra: Partial<Request> = {}) => handleRequest(repo, { roomCode: 'HOST', playerId: id, token: id.repeat(64), action: 'join', ...extra }, 1);
  await call('a', { runId: crypto.randomUUID(), roster }); await call('b'); await call('c');
  repo.host = 'b';
  const migrated = roster.map(p => ({ ...p, isHost: p.id === 'b' }));
  await assert.rejects(() => call('a', { runId: crypto.randomUUID(), roster }), /current room host/);
  const next = await call('b', { runId: crypto.randomUUID(), roster: migrated });
  assert.equal(next.view.phase, 'lobby'); assert.equal(repo.row!.state.hostId, 'b');
});

test('role screens show spotlight instructions, disable own bluff, and reveal who fooled whom', t => {
  // Render the live client snapshot rather than SSR's pre-game hydration state.
  t.mock.method(React, 'useSyncExternalStore', (_subscribe, getSnapshot) => getSnapshot());
  const g = game();
  const show = (id: string) => useGuessBetrayalStore.setState({ ...viewFor(g, id, 2), currentPlayerId: id });
  show('a');
  assert.match(renderToStaticMarkup(createElement(GBAnswering, { busy: false, onSubmitAnswer() {}, onReroll() {} })), /Answer truthfully and secretly/);
  show('b');
  assert.match(renderToStaticMarkup(createElement(GBAnswering, { busy: false, onSubmitAnswer() {}, onReroll() {} })), /Pretend to be A/);
  fill(g); show('b');
  const voting = renderToStaticMarkup(createElement(GBGuessing, { busy: false, onVote() {} }));
  assert.match(voting, /disabled=""[^>]*><div class="gb-answer-text">answer-b/);
  assert.match(voting, /Which ONE answer/);
  show('a');
  const watching = renderToStaticMarkup(createElement(GBGuessing, { busy: false, onVote() {} }));
  assert.match(watching, /You do not vote or earn points/); assert.ok(!watching.includes('Lock In Vote'));
  command(g, 'b', { type: 'vote', answerId: g.answers.find(a => a.playerId === 'a')!.id }, 2);
  command(g, 'c', { type: 'vote', answerId: g.answers.find(a => a.playerId === 'b')!.id }, 2);
  show('c');
  const revealed = renderToStaticMarkup(createElement(GBResults));
  assert.match(revealed, /Bluff by B/); assert.match(revealed, /Fooled: C/); assert.match(revealed, /B: \+2 points/);
});
