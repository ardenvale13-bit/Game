// Private authoritative state. Only viewFor() output may leave the server.
import { getRandomQuestion } from '../src/games/guess-betrayal/questionData.js';
import type { QuestionCategory } from '../src/games/guess-betrayal/questionData.js';
import { shuffleArray } from '../src/utils/random.js';

export interface Identity { id: string; name: string; avatarId: string; avatarFilename: string; isHost: boolean }
export interface Player extends Identity { score: number; roundScore: number; lastSeen: number; left: boolean }
export interface Answer { id: string; text: string; playerId: string }
export type Phase = 'lobby' | 'answering' | 'guessing' | 'results' | 'game-over';
export interface Game {
  gameId: string; players: Player[]; hostId: string; sessions: Record<string, string>;
  phase: Phase; currentRound: number; maxRounds: number; category: QuestionCategory;
  spotlightId: string; currentQuestion: string; usedQuestions: string[]; promptVersion: number;
  answers: Answer[]; votes: Record<string, string>; deadline: number; rerolled: boolean;
  voidReason: string; endReason: string;
}
export const active = (p: Player, now: number) => !p.left && now - p.lastSeen < 30000;
export function createGame(players: Identity[], hostId: string, rounds: number, category: QuestionCategory, now: number): Game {
  if (players.length < 3 || players.length > 30 || new Set(players.map(p => p.id)).size !== players.length || !players.some(p => p.id === hostId)) throw new Error('Need 3–30 distinct players.');
  return { gameId: crypto.randomUUID(), players: players.map(p => ({ ...p, isHost: p.id === hostId, score: 0, roundScore: 0, lastSeen: now, left: false })), hostId, sessions: {}, phase: 'lobby', currentRound: 0,
    maxRounds: Math.ceil(Math.max(1, Math.min(30, rounds)) / players.length) * players.length, category,
    spotlightId: '', currentQuestion: '', usedQuestions: [], promptVersion: 0, answers: [], votes: {}, deadline: now + 60000, rerolled: false, voidReason: '', endReason: '' };
}
function prompt(g: Game) {
  g.currentQuestion = getRandomQuestion(g.category, g.usedQuestions);
  g.usedQuestions.push(g.currentQuestion);
  g.promptVersion++;
}
export function startRound(g: Game, now: number) {
  g.currentRound++;
  g.spotlightId = g.players[(g.currentRound - 1) % g.players.length].id;
  g.players.forEach(p => { p.roundScore = 0; });
  g.answers = []; g.votes = {}; g.rerolled = false; g.voidReason = '';
  prompt(g); g.phase = 'answering'; g.deadline = now + 50000;
}
function voidRound(g: Game, reason: string, now: number) {
  g.voidReason = reason; g.phase = 'results'; g.deadline = now + 10000;
  // A void round never reveals an isolated truth or incomplete submissions.
  g.answers = []; g.votes = {};
}
export function beginVoting(g: Game, now: number) {
  if (g.phase !== 'answering') return;
  if (!g.answers.some(a => a.playerId === g.spotlightId)) return voidRound(g, 'Spotlight did not answer. No points this round.', now);
  if (g.answers.filter(a => a.playerId !== g.spotlightId).length < 2) return voidRound(g, 'Fewer than two bluffs arrived. No points this round.', now);
  g.answers = shuffleArray(g.answers); g.phase = 'guessing'; g.deadline = now + 65000;
}
export function reveal(g: Game, now: number) {
  if (g.phase !== 'guessing') return; // Phase guard makes scoring idempotent.
  for (const [voter, answerId] of Object.entries(g.votes)) {
    const answer = g.answers.find(a => a.id === answerId)!;
    const scorer = g.players.find(p => p.id === (answer.playerId === g.spotlightId ? voter : answer.playerId));
    if (scorer && scorer.id !== g.spotlightId) { scorer.score++; scorer.roundScore++; }
  }
  g.phase = 'results'; g.deadline = now + 10000;
}
export function tick(g: Game, now: number) {
  if (g.phase === 'game-over') return;
  const present = g.players.filter(p => active(p, now));
  if (g.phase === 'lobby') {
    if (g.players.every(p => g.sessions[p.id] && active(p, now))) startRound(g, now);
    else if (now >= g.deadline) { g.phase = 'game-over'; g.endReason = 'Not everyone connected. Return to the lobby to start again.'; }
    return;
  }
  if (g.phase === 'answering' && !g.answers.some(a => a.playerId === g.spotlightId) && !active(g.players.find(p => p.id === g.spotlightId)!, now)) {
    voidRound(g, 'Spotlight left without answering. No points this round.', now);
  }
  if (present.length < 3) {
    g.phase = 'game-over'; g.endReason = 'Fewer than three players remain. Game ended without further points.'; return;
  }
  if (g.phase === 'answering' && (now >= g.deadline || present.every(p => g.answers.some(a => a.playerId === p.id)))) beginVoting(g, now);
  if (g.phase === 'guessing' && (now >= g.deadline || present.filter(p => p.id !== g.spotlightId).every(p => g.votes[p.id]))) reveal(g, now);
  if (g.phase === 'results' && now >= g.deadline) {
    if (g.currentRound >= g.maxRounds) g.phase = 'game-over'; else startRound(g, now);
  }
}
export type Command = { type: 'answer'; text: string } | { type: 'vote'; answerId: string } | { type: 'reroll' } | { type: 'leave' } | { type: 'end' };
export function command(g: Game, playerId: string, c: Command, now: number): boolean {
  const p = g.players.find(p => p.id === playerId);
  if (!p) return false;
  if (c.type === 'leave') { p.left = true; tick(g, now); return true; }
  if (c.type === 'end') { if (playerId !== g.hostId) return false; g.phase = 'game-over'; g.endReason = 'Host ended the game.'; return true; }
  if (!active(p, now) || now >= g.deadline) return false;
  if (c.type === 'answer') {
    if (g.phase !== 'answering' || typeof c.text !== 'string' || !c.text.trim() || c.text.trim().length > 200 || g.answers.some(a => a.playerId === playerId)) return false;
    g.answers.push({ id: crypto.randomUUID(), text: c.text.trim(), playerId });
  } else if (c.type === 'vote') {
    if (g.phase !== 'guessing' || playerId === g.spotlightId || g.votes[playerId] || !g.answers.some(a => a.id === c.answerId && a.playerId !== playerId)) return false;
    g.votes[playerId] = c.answerId;
  } else if (c.type === 'reroll') {
    if (g.phase !== 'answering' || playerId !== g.spotlightId || g.answers.length || g.rerolled) return false;
    g.rerolled = true; prompt(g); g.deadline = now + 50000;
  } else return false;
  tick(g, now); return true;
}
export function viewFor(g: Game, playerId: string, now: number) {
  const revealed = g.phase === 'results' && !g.voidReason;
  const own = g.answers.find(a => a.playerId === playerId);
  return {
    gameId: g.gameId, phase: g.phase, currentRound: g.currentRound, maxRounds: g.maxRounds, category: g.category,
    spotlightId: g.spotlightId, currentQuestion: g.currentQuestion, promptVersion: g.promptVersion,
    timeRemaining: Math.max(0, Math.ceil((g.deadline - now) / 1000)), voidReason: g.voidReason, endReason: g.endReason,
    canReroll: g.phase === 'answering' && playerId === g.spotlightId && !g.answers.length && !g.rerolled,
    players: g.players.map(p => ({ id: p.id, name: p.name, avatarId: p.avatarId, avatarFilename: p.avatarFilename,
      isHost: p.isHost, score: p.score, roundScore: p.roundScore, active: active(p, now),
      hasAnswered: g.answers.some(a => a.playerId === p.id), hasGuessed: revealed ? !!g.votes[p.id] : p.id === playerId && !!g.votes[p.id] })),
    ownAnswerId: own?.id ?? '', ownAnswer: own?.text ?? '', ownVote: g.votes[playerId] ?? '',
    shuffledAnswers: g.phase === 'guessing' || revealed ? g.answers.map(a => revealed ? { ...a, isReal: a.playerId === g.spotlightId } : { id: a.id, text: a.text }) : [],
    votes: revealed ? { ...g.votes } : {},
  };
}
export type GBView = ReturnType<typeof viewFor>;
