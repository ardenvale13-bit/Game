import test from 'node:test';
import assert from 'node:assert/strict';
import type { RealtimeChannel } from '@supabase/supabase-js';
import wyr from '../src/games/wyr/wyrStore';
import drawing from '../src/store/gameStore';
import meme from '../src/games/meme/memeStore';
import ff from '../src/games/family-feud/familyFeudStore';
import codenames from '../src/games/codenames/codenamesStore';
import { countSolutions, generatePuzzle } from '../src/games/sudoku/sudokuLogic';
import { initialBoard, resolveChessMove } from '../src/games/chess/chessLogic';
import { createBoard, resolveCheckersMove } from '../src/games/checkers/checkersLogic';
import { restoreBoardState, saveBoardState, clearBoardState } from '../src/lib/boardSession';
import { projectGamePayload } from '../src/lib/gamePrivacy';
import { newIdentity, open, peerKey, seal } from '../src/lib/privateMessages';
import { createPrivateGameChannel } from '../src/lib/privateChannel';

const memory = new Map<string, string>();
Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => memory.set(key, value),
  removeItem: (key: string) => memory.delete(key),
} });
const players = ['a', 'b', 'c'].map(id => ({ id, name: id, avatarId: id, avatarFilename: `${id}.png`, isHost: id === 'a' }));

test('turn changes discard the drawing, guesses and old point awards', () => {
  const game = drawing.getState();
  game.setPlayers(players.map(p => ({ ...p, score: 0, joinedAt: 1, isDrawing: false,
    hasGuessedCorrectly: false, avatar: { id: p.id, name: p.id, filename: p.avatarFilename, category: 'misc' } })));
  game.startWordSelection();
  game.addDrawCommand({ type: 'start', x: 0.4, y: 0.3 });
  assert.ok(game.submitGuess('b', 'b', drawing.getState().currentWord!));
  game.endRound();
  game.endRound();
  assert.equal(drawing.getState().players[0].score, 10);
  assert.deepEqual(drawing.getState().drawCommands, []);
  assert.equal(game.submitGuess('c', 'c', drawing.getState().currentWord!), false);
  game.nextRound();
  assert.equal(game.getCurrentDrawer()?.id, 'b');
  assert.equal(drawing.getState().messages.length, 1);
  assert.equal(drawing.getState().players[1].hasGuessedCorrectly, false);
});

test('Meme It starts each caption timer at 45 seconds and keeps voting at 20', () => {
  meme.getState().initFromLobby(players);
  meme.getState().startCaptionPhase('first', '/first', false, 1);
  assert.equal(meme.getState().timeRemaining, 45);
  meme.getState().startVotingPhase();
  assert.equal(meme.getState().timeRemaining, 20);
  meme.getState().startCaptionPhase('next', '/next', false, 2);
  assert.equal(meme.getState().timeRemaining, 45);
});

test('Would You Rather gives neither side points for a tie and scores each round once', () => {
  wyr.getState().initFromLobby(players.slice(0, 2));
  wyr.getState().startRound({ optionA: 'A', optionB: 'B' }, 0);
  wyr.getState().castVote('a', 'A'); wyr.getState().castVote('b', 'B');
  wyr.getState().revealResults(); wyr.getState().revealResults();
  assert.equal(wyr.getState().roundResults[0].majorityOption, null);
  assert.deepEqual(wyr.getState().players.map(p => p.score), [0, 0]);
  assert.equal(wyr.getState().roundResults.length, 1);
  wyr.getState().startRound({ optionA: 'A', optionB: 'B' }, 1);
  wyr.getState().castVote('a', 'B'); wyr.getState().castVote('b', 'B');
  wyr.getState().revealResults(); wyr.getState().revealResults();
  assert.deepEqual(wyr.getState().players.map(p => p.score), [1, 1]);
});
test('Make It Meme rejects self-votes, unknown/missing captions, repeat votes and late votes', () => {
  meme.getState().initFromLobby(players);
  meme.getState().startCaptionPhase('template', 'template.png', false, 1);
  meme.getState().submitCaption('a', 'caption A'); meme.getState().submitCaption('b', 'caption B');
  meme.getState().castVote('a', 'b');
  assert.equal(meme.getState().players[0].votedForPlayerId, null);
  meme.getState().startVotingPhase();
  for (const id of ['a', 'c', 'missing']) meme.getState().castVote('a', id);
  assert.equal(meme.getState().players[0].votedForPlayerId, null);
  meme.getState().castVote('a', 'b'); meme.getState().castVote('a', 'a');
  assert.equal(meme.getState().players[0].votedForPlayerId, 'b');
  meme.getState().revealResults(); meme.getState().revealResults();
  meme.getState().castVote('c', 'b');
  assert.deepEqual(meme.getState().players.map(p => p.score), [0, 1, 0]);
});
test('Family Feud never overwrites the local identity with a host recovery snapshot', () => {
  ff.getState().resetGame(); ff.getState().setCurrentPlayer('guest');
  assert.ok(!('currentPlayerId' in ff.getState().getFullState()));
  ff.getState().setFullState({ currentPlayerId: 'host', pinkScore: 25 });
  assert.equal(ff.getState().currentPlayerId, 'guest'); assert.equal(ff.getState().pinkScore, 25);
});
test('Sudoku generates unique puzzles at every difficulty without mutating the tested grid', () => {
  for (const difficulty of ['easy', 'medium', 'hard'] as const) for (let i = 0; i < 3; i++) {
    const { puzzle, solution } = generatePuzzle(difficulty); const before = structuredClone(puzzle);
    assert.equal(countSolutions(puzzle), 1); assert.deepEqual(puzzle, before);
    assert.ok(puzzle.flat().some(cell => cell === null));
    puzzle.forEach((row, r) => row.forEach((cell, c) => { if (cell !== null) assert.equal(cell, solution[r][c]); }));
  }
});
test('Chess resolves only a legal canonical move and rejects forged flags, empty squares and illegal moves', () => {
  const board = initialBoard(); const rights = { wK: true, wQ: true, bK: true, bQ: true };
  assert.equal(resolveChessMove(board, 'b', rights, null, { from: [0,0], to: [4,4] }), null);
  assert.equal(resolveChessMove(board, 'b', rights, null, { from: [7,1], to: [5,2] }), null);
  assert.equal(resolveChessMove(board, 'b', rights, null, { from: [99,99], to: [0,0] }), null);
  assert.equal(resolveChessMove(board, 'b', rights, null, null), null);
  const legal = resolveChessMove(board, 'b', rights, null, { from: [1,0], to: [3,0], castle: 'K', enPassant: true });
  assert.deepEqual(legal?.from, [1,0]); assert.equal(legal?.castle, undefined); assert.equal(legal?.enPassant, undefined);
});
test('Checkers rejects arbitrary captures, wrong pieces and incomplete forced jumps', () => {
  const board = createBoard();
  assert.ok(resolveCheckersMove(board, 2, { from: [2,1], to: [3,0], captures: [] }));
  assert.equal(resolveCheckersMove(board, 2, { from: [2,1], to: [3,0], captures: [[5,0]] }), null);
  assert.equal(resolveCheckersMove(board, 2, { from: [5,0], to: [4,1], captures: [] }), null);
  const chain = Array.from({ length: 8 }, () => Array(8).fill(null));
  chain[5][0] = { player: 1, king: false }; chain[4][1] = { player: 2, king: false }; chain[2][3] = { player: 2, king: false };
  assert.equal(resolveCheckersMove(chain, 1, { from: [5,0], to: [3,2], captures: [[4,1]] }), null);
  assert.ok(resolveCheckersMove(chain, 1, { from: [5,0], to: [1,4], captures: [[4,1],[2,3]] }));
});
test('board recovery survives remount, scopes state by game, and clears on a fresh match', () => {
  for (const game of ['chess', 'checkers', 'connect4', 'tictactoe']) {
    const snapshot = { board: [game], turn: 2, scores: { a: 4 } };
    saveBoardState('ROOM', game, snapshot);
    assert.deepEqual(restoreBoardState('ROOM', game, {}), snapshot);
    clearBoardState('ROOM', game); assert.deepEqual(restoreBoardState('ROOM', game, {}), {});
  }
});
test('privacy projections hide card hands and deck, the answer key, and unrevealed Feud answers', () => {
  const cards = [{ id: 'secret-card', color: 'pink', value: '7', points: 7 }];
  const uno = projectGamePayload('uno', 'uno_game_state', { players: [{ id: 'a', hand: cards }, { id: 'b', hand: cards }], drawPile: cards }, 'b', {})!;
  assert.equal((uno.players as { hand: unknown[] }[])[0].hand.length, 1);
  assert.ok(!JSON.stringify((uno.players as unknown[])[0]).includes('secret-card'));
  assert.deepEqual((uno.players as { hand: unknown[] }[])[1].hand, cards);
  assert.ok(!JSON.stringify(uno.drawPile).includes('secret-card'));
  assert.deepEqual(projectGamePayload('cah', 'cah_round_start', { playerHands: { a: cards, b: cards } }, 'b', {})!.playerHands, { b: cards });
  const state = { phase: 'guessing', players: [{ id: 'b', role: 'operative' }, { id: 'c', role: 'spymaster' }] };
  const board = [{ word: 'DOG', type: 'assassin', isRevealed: false }, { word: 'CAT', type: 'pink', isRevealed: true }];
  assert.deepEqual((projectGamePayload('codenames', 'cn_game_state', { board }, 'b', state)!.board as {type: string}[]).map(c => c.type), ['neutral', 'pink']);
  assert.deepEqual(projectGamePayload('codenames', 'cn_game_state', { board }, 'c', state)!.board, board);
  const feud = projectGamePayload('familyfeud', 'ff_full_state', { currentPlayerId: 'a', currentQuestion: { question: 'Q', answers: [{ text: 'SECRET' }] }, boardAnswers: [{ text: 'SECRET', points: 10, revealed: false }] }, 'b', { phase: 'board-play' })!;
  assert.ok(!JSON.stringify(feud).includes('SECRET')); assert.ok(!('currentPlayerId' in feud));
});
test('word projections allow the drawer/picker but hide unknown letters from guessers until reveal', () => {
  const state = { phase: 'guessing', players: [{ id: 'a' }, { id: 'b' }], currentDrawerIndex: 0, currentPickerIndex: 0, secretWord: 'CAT DOG', guessedLetters: ['A', 'D'] };
  assert.equal(projectGamePayload('pictionary', 'game_state', { currentWord: 'secret' }, 'b', state)!.currentWord, null);
  assert.equal(projectGamePayload('pictionary', 'game_state', { currentWord: 'secret' }, 'a', state)!.currentWord, 'secret');
  assert.equal(projectGamePayload('hangman', 'hm_guess_result', {}, 'b', state)!.secretWord, '_A_ D__');
  assert.equal(projectGamePayload('hangman', 'hm_round_result', {}, 'b', { ...state, phase: 'won' })!.secretWord, 'CAT DOG');
  assert.equal(projectGamePayload('hangman', 'hm_game_state', {}, 'a', state)!.secretWord, 'CAT DOG');
});
test('Codenames roles cannot be changed mid-game to obtain the spymaster answer key', () => {
  codenames.setState({ phase: 'team-setup', players: players.map(p => ({ ...p, team: 'pink', role: 'operative' })) });
  codenames.getState().setPlayerTeamRole('b', 'blue', 'spymaster');
  assert.equal(codenames.getState().players[1].role, 'spymaster');
  codenames.setState({ phase: 'operative-guess' });
  codenames.getState().setPlayerTeamRole('c', 'pink', 'spymaster'); codenames.getState().clearPlayerTeamRole('b');
  assert.equal(codenames.getState().players[2].role, 'operative'); assert.equal(codenames.getState().players[1].role, 'spymaster');
});
test('encrypted messages are readable only by their recipient and reject tampering or wrong routing context', async () => {
  const a = await newIdentity(), b = await newIdentity(), c = await newIdentity();
  const ab = await peerKey(a, b.publicKey), ba = await peerKey(b, a.publicKey), ca = await peerKey(c, a.publicKey);
  const wire = await seal(ab, 'room:a:b', { secret: 'private answer' });
  assert.ok(!JSON.stringify(wire).includes('private answer'));
  assert.deepEqual(await open(ba, 'room:a:b', wire), { secret: 'private answer' });
  await assert.rejects(() => open(ca, 'room:a:b', wire));
  await assert.rejects(() => open(ba, 'other-room:a:b', wire));
  await assert.rejects(() => open(ba, 'room:a:b', { ...wire, bytes: (wire.bytes[0] === 'A' ? 'B' : 'A') + wire.bytes.slice(1) }));
});

type Message = { type: string; event: string; payload: Record<string, unknown> };
class Bus {
  channels = new Set<FakeChannel>(); packets: Message[] = [];
  channel() { const channel = new FakeChannel(this); this.channels.add(channel); return channel; }
  deliver(sender: FakeChannel, message: Message) {
    this.packets.push(structuredClone(message));
    for (const channel of this.channels) if (channel !== sender) channel.deliver(message);
  }
}
class FakeChannel {
  listeners = new Map<string, ((message: {payload: Record<string, unknown>}) => void)[]>();
  constructor(public bus: Bus) {}
  on(_type: string, filter: {event: string}, callback: (message: {payload: Record<string, unknown>}) => void) {
    this.listeners.set(filter.event, [...(this.listeners.get(filter.event) ?? []), callback]); return this;
  }
  subscribe(callback: (status: string) => void) { queueMicrotask(() => callback('SUBSCRIBED')); return this; }
  async send(message: Message) { this.bus.deliver(this, message); return 'ok'; }
  deliver(message: Message) { for (const listener of this.listeners.get(message.event) ?? []) listener({ payload: message.payload }); }
  async unsubscribe() { this.bus.channels.delete(this); return 'ok'; }
}
async function until(condition: () => boolean) {
  for (let i = 0; i < 200; i++) { if (condition()) return; await new Promise(resolve => setTimeout(resolve, 5)); }
  assert.ok(condition(), 'private channel did not become ready/deliver');
}
test('three encrypted channels deliver private answers, reject spoofed sender IDs/replays and reconnect', async t => {
  const bus = new Bus(); const channels: RealtimeChannel[] = [];
  const topic = `test-${crypto.randomUUID()}`;
  const ready = new Set<string>(); const delivered: Record<string, Record<string, unknown>[]> = { a: [], b: [], c: [] };
  const raw = new Map<string, FakeChannel>();
  const connect = (id: string) => {
    const socket = bus.channel(); raw.set(id, socket);
    const channel = createPrivateGameChannel(topic, id, id === 'a', socket as unknown as RealtimeChannel, () => players);
    channels.push(channel);
    channel.on('broadcast', { event: 'own_answer' }, ({payload}) => { delivered[id].push(payload); });
    channel.on('broadcast', { event: 'answer' }, ({payload}) => { delivered[id].push(payload); });
    channel.subscribe(status => { if (status === 'SUBSCRIBED') ready.add(id); }); return channel;
  };
  const host = connect('a'); let b = connect('b'); const c = connect('c');
  t.after(async () => { await Promise.all(channels.map(channel => channel.unsubscribe())); });
  await until(() => ready.size === 3);
  const before = bus.packets.filter(p => p.event === 'packet').length;
  await host.send({ type: 'broadcast', event: 'answer', payload: { text: 'shared update' } });
  await until(() => delivered.b.length === 1 && delivered.c.length === 1);
  assert.equal(bus.packets.filter(p => p.event === 'packet').length, before + 1);
  delivered.b.length = delivered.c.length = 0;
  await host.send({ type: 'broadcast', event: 'own_answer', payload: { targetPlayerId: 'b', answerId: 'secret-id' } });
  await until(() => delivered.b.length === 1);
  assert.equal(delivered.c.length, 0);
  assert.ok(bus.packets.every(p => p.event === 'key' || p.event === 'packet'));
  assert.ok(!JSON.stringify(bus.packets).includes('secret-id'));
  const replay = bus.packets.findLast(p => p.event === 'packet')!;
  bus.deliver(raw.get('a')!, replay); await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(delivered.b.length, 1);
  await c.send({ type: 'broadcast', event: 'answer', payload: { senderId: 'b', answer: 'forged' } });
  await new Promise(resolve => setTimeout(resolve, 20)); assert.equal(delivered.a.length, 0);
  await b.send({ type: 'broadcast', event: 'answer', payload: { senderId: 'b', answer: 'true submission' } });
  await until(() => delivered.a.length === 1); assert.equal(delivered.c.length, 0);
  await b.unsubscribe(); ready.delete('b'); b = connect('b');
  await until(() => ready.has('b'));
  bus.deliver(raw.get('a')!, replay);
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(delivered.b.length, 1, 'old packets must stay rejected after a refresh');
  await host.send({ type: 'broadcast', event: 'own_answer', payload: { targetPlayerId: 'b', answerId: 'same-submission-after-refresh' } });
  await until(() => delivered.b.length === 2);
  void host.send({ type: 'broadcast', event: 'own_answer', payload: { targetPlayerId: 'b', answerId: 'final-before-navigation' } });
  await host.unsubscribe();
  await until(() => delivered.b.length === 3);
});
