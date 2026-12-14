import { create } from 'zustand';
import type { GBView } from '../../../server/guessBetrayal';

// Only the requesting player's redacted server view belongs in this store.
export type GBAnswer = GBView['shuffledAnswers'][number];
export type GBPlayer = GBView['players'][number];
const initial: GBView = {
  gameId: '', phase: 'lobby', players: [], currentRound: 0, maxRounds: 0, category: 'blend',
  spotlightId: '', currentQuestion: '', promptVersion: 0, timeRemaining: 0,
  voidReason: '', endReason: '', canReroll: false, ownAnswerId: '', ownAnswer: '', ownVote: '', shuffledAnswers: [], votes: {},
};
const useGuessBetrayalStore = create<GBView & {
  currentPlayerId: string | null;
  getLeaderboard: () => GBPlayer[];
  resetGame: () => void;
}>((set, get) => ({
  ...initial, currentPlayerId: null,
  getLeaderboard: () => [...get().players].sort((a, b) => b.score - a.score),
  resetGame: () => set({ ...initial, currentPlayerId: null }),
}));
export default useGuessBetrayalStore;
