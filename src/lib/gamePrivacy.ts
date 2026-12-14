type Data = Record<string, unknown>;
const records = (value: unknown) => Array.isArray(value) ? value as Data[] : [];
const hiddenCards = (value: unknown) => records(value).map((_, i) => ({ id: `hidden-${i}`, color: null, value: 'hidden', points: 0 }));

// Project before encryption: recipients never receive another role's secrets.
export function projectGamePayload(game: string, event: string, payload: Data, recipient: string, source: object): Data | null {
  const state = source as Data;
  const p = structuredClone(payload);
  if (typeof p.targetPlayerId === 'string' && p.targetPlayerId !== recipient) return null;
  if (game === 'uno') {
    if (p.players) p.players = records(p.players).map(player => ({ ...player, hand: player.id === recipient ? player.hand : hiddenCards(player.hand) }));
    if (p.drawPile) p.drawPile = hiddenCards(p.drawPile);
  }
  if (game === 'cah') {
    if (p.playerHands) p.playerHands = { [recipient]: (p.playerHands as Data)[recipient] ?? [] };
    if (p.players) p.players = records(p.players).map(player => ({ ...player,
      ...(player.hand ? { hand: player.id === recipient ? player.hand : [] } : {}),
      ...(player.selectedCards ? { selectedCards: player.id === recipient ? player.selectedCards : [] } : {}),
    }));
  }
  if (game === 'codenames' && p.board) {
    const role = records(state.players).find(player => player.id === recipient)?.role;
    if (role !== 'spymaster' && state.phase !== 'game-over') p.board = records(p.board).map(card => ({ ...card, type: card.isRevealed ? card.type : 'neutral' }));
  }
  if (game === 'pictionary' && 'currentWord' in p) {
    const drawer = records(state.players)[state.currentDrawerIndex as number];
    if (drawer?.id !== recipient && state.phase !== 'round-end' && state.phase !== 'game-over') p.currentWord = null;
  }
  if (game === 'hangman' && ['hm_game_state', 'hm_full_state', 'hm_guess_result', 'hm_round_result'].includes(event)) {
    const picker = records(state.players)[state.currentPickerIndex as number];
    const word = String(state.secretWord ?? '');
    const letters = state.guessedLetters as string[];
    p.secretWord = picker?.id === recipient || ['won', 'lost', 'game-over'].includes(String(state.phase)) ? word
      : word.split('').map(letter => letter === ' ' || letters.includes(letter) ? letter : '_').join('');
  }
  if (game === 'familyfeud') {
    delete p.currentPlayerId;
    const reveal = ['round-results', 'game-over'].includes(String(state.phase));
    if (!reveal && p.currentQuestion) p.currentQuestion = { ...(p.currentQuestion as Data), answers: [] };
    if (!reveal && p.boardAnswers) p.boardAnswers = records(p.boardAnswers).map(answer => answer.revealed ? answer : { ...answer, text: '', points: 0 });
  }
  return p;
}
