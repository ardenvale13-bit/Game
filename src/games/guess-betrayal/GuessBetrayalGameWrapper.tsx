import { useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import useLobbyStore from '../../store/lobbyStore';
import useGuessBetrayalStore from './guessBetrayalStore';
import { useGuessBetrayalSync } from '../../hooks/useGuessBetrayalSync';
import GBAnswering from './components/GBAnswering';
import GBGuessing from './components/GBGuessing';
import GBResults from './components/GBResults';
import GBGameOver from './components/GBGameOver';

export default function GuessBetrayalGameWrapper() {
  const navigate = useNavigate();
  const { roomCode = '' } = useParams();
  const playerId = useLobbyStore(s => s.currentPlayerId) ?? '';
  const isHost = useLobbyStore(s => s.players.find(p => p.id === playerId)?.isHost ?? false);
  const state = useGuessBetrayalStore();
  const { send, error, busy } = useGuessBetrayalSync(roomCode, playerId, isHost);
  useEffect(() => () => useGuessBetrayalStore.getState().resetGame(), []);
  const leave = async () => {
    await send({ type: 'leave' });
    // Keep the session capability for reconnect and future games in this room.
    if (isHost) sessionStorage.removeItem(`gb-run:${roomCode}`);
    state.resetGame();
    useLobbyStore.getState().endGame();
    navigate(`/lobby/${roomCode}`);
  };
  return <>
    <div style={{ position: 'fixed', top: 8, right: 8, zIndex: 1000, display: 'flex', gap: 6 }}>
      <button className="btn btn-ghost btn-small" disabled={busy} onClick={() => void leave()}>← Lobby</button>
      {isHost && <button className="btn btn-small" disabled={busy} onClick={() => void send({ type: 'end' })}>End Game</button>}
    </div>
    {error && <div role="alert" className="gb-question-reminder" style={{ marginTop: 48 }}>{error}</div>}
    <details className="gb-question-reminder" style={{ marginTop: 48 }}>
      <summary>How to play Guess Betrayal</summary>
      <p>Everyone pretends to be one player. Can you spot their real answer?</p>
      <p>The spotlight answers truthfully. Everyone else writes a convincing fake as that person. The spotlight may reroll once before anyone submits.</p>
      <p>Pick ONE real answer. You cannot vote for your own fake; the spotlight watches. Votes stay hidden until reveal.</p>
      <p>+1 for a correct vote; +1 for each vote your fake attracts. The spotlight earns no points. Everyone gets equal scheduled spotlight turns; round totals round up to complete rotations.</p>
      <p>Missing truth or fewer than two bluffs voids the round with no points. Missing votes score nothing. A disconnected player has 30 seconds to reconnect; fewer than three remaining players ends the game early.</p>
    </details>
    {state.phase === 'lobby' && <div className="gb-loading"><div className="spinner" /><span>Waiting for all players to connect…</span></div>}
    {state.phase === 'answering' && <GBAnswering key={`${state.gameId}:${state.currentRound}:${state.promptVersion}`} busy={busy} onSubmitAnswer={text => void send({ type: 'answer', text })} onReroll={() => void send({ type: 'reroll' })} />}
    {state.phase === 'guessing' && <GBGuessing key={`${state.gameId}:${state.currentRound}`} busy={busy} onVote={answerId => void send({ type: 'vote', answerId })} />}
    {state.phase === 'results' && <GBResults />}
    {state.phase === 'game-over' && <><p className="gb-question-reminder">{state.endReason}</p><GBGameOver onPlayAgain={() => void leave()} /></>}
  </>;
}
