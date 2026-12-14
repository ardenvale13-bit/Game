import { command, createGame, tick, viewFor } from './guessBetrayal.js';
import type { Command, Game, Identity } from './guessBetrayal.js';
import type { QuestionCategory } from '../src/games/guess-betrayal/questionData.js';

export interface Row { room_code: string; revision: string; state: Game }
export interface Repository {
  hostId: (room: string) => Promise<string | null>;
  read: (room: string) => Promise<Row | null>;
  insert: (row: Row) => Promise<boolean>;
  replace: (row: Row, previous: string) => Promise<boolean>;
}
export interface Request {
  roomCode: string; playerId: string; token: string; action: 'join' | 'sync' | 'command';
  gameId?: string; round?: number; promptVersion?: number; command?: Command;
  runId?: string; roster?: Identity[]; rounds?: number; category?: QuestionCategory;
}
const categories = ['personal', 'wouldyou', 'hottakes', 'hypotheticals', 'community', 'blend'];
const hash = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))), b => b.toString(16).padStart(2, '0')).join('');
export async function handleRequest(repo: Repository, req: Request, now = Date.now()) {
  const safeId = (id: unknown) => typeof id === 'string' && /^[a-zA-Z0-9-]{1,100}$/.test(id) && !Object.hasOwn(Object.prototype, id) && id !== 'prototype';
  if (!req || typeof req.roomCode !== 'string' || !/^[a-zA-Z0-9-]{3,32}$/.test(req.roomCode) || !safeId(req.playerId) || typeof req.token !== 'string' || !/^[a-f0-9]{64}$/.test(req.token)) throw new Error('Invalid session.');
  const secret = await hash(req.token);
  for (let attempt = 0; attempt < 12; attempt++) {
    const row = await repo.read(req.roomCode);
    let g = row ? structuredClone(row.state) : null;
    const newRun = req.action === 'join' && req.runId && req.runId !== g?.gameId;
    if (!g || newRun) {
      if (req.action !== 'join' || !req.runId || !req.roster) throw new Error('Waiting for the host to open the game.');
      if (await repo.hostId(req.roomCode) !== req.playerId) throw new Error('Only the current room host can open a new game.');
      if (g?.sessions[req.playerId] && g.sessions[req.playerId] !== secret) throw new Error('This player already has a private session. Rejoin from the original tab.');
      if (!/^[a-f0-9-]{36}$/.test(req.runId) || !Array.isArray(req.roster) || req.roster.length > 30 || !req.roster.every(p => p && safeId(p.id) && ['id', 'name', 'avatarId', 'avatarFilename'].every(k => typeof p[k as keyof Identity] === 'string' && String(p[k as keyof Identity]).length <= 100))) throw new Error('Invalid roster.');
      if (req.roster.filter(p => p.isHost).length !== 1 || !req.roster.some(p => p.id === req.playerId && p.isHost)) throw new Error('Host must open the game.');
      g = createGame(req.roster, req.playerId, Number.isFinite(req.rounds) ? req.rounds! : 8, categories.includes(req.category ?? '') ? req.category! : 'blend', now);
      g.gameId = req.runId;
    }
    const p = g.players.find(p => p.id === req.playerId);
    if (!p) throw new Error('You are not in this game roster.');
    if (g.sessions[p.id] && g.sessions[p.id] !== secret) throw new Error('This player already has a private session. Rejoin from the original tab.');
    if (!g.sessions[p.id]) {
      if (req.action !== 'join' || g.phase !== 'lobby') throw new Error('Session not registered.');
      g.sessions[p.id] = secret;
    }
    tick(g, now);
    p.lastSeen = now;
    if (req.action === 'join') p.left = false;
    let accepted = true;
    if (req.action === 'command') {
      accepted = req.gameId === g.gameId && req.round === g.currentRound && req.promptVersion === g.promptVersion && !!req.command && command(g, p.id, req.command, now);
    } else if (req.action !== 'join' && req.action !== 'sync') throw new Error('Invalid action.');
    tick(g, now);
    const next: Row = { room_code: req.roomCode, revision: crypto.randomUUID(), state: g };
    if (row ? await repo.replace(next, row.revision) : await repo.insert(next)) return { accepted, view: viewFor(g, p.id, now) };
  }
  throw new Error('Game is busy. Please retry.');
}
