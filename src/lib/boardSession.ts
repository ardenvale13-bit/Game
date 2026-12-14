export type BoardGame = 'chess' | 'checkers' | 'connect4' | 'tictactoe';
export const boardKey = (room: string, game: string) => `board-session:${room}:${game}`;
export function saveBoardState(room: string, game: string, state: unknown) {
  sessionStorage.setItem(boardKey(room, game), JSON.stringify(state));
}
export function restoreBoardState<T>(room: string, game: string, initial: T): T {
  try {
    const saved = sessionStorage.getItem(boardKey(room, game));
    if (saved) return JSON.parse(saved) as T;
  } catch { sessionStorage.removeItem(boardKey(room, game)); }
  saveBoardState(room, game, initial);
  return initial;
}
export function clearBoardState(room: string, game: string) { sessionStorage.removeItem(boardKey(room, game)); }
