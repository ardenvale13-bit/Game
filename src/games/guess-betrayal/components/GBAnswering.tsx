import { useState } from 'react';
import useGuessBetrayalStore from '../guessBetrayalStore';

interface Props { onSubmitAnswer: (answer: string) => void; onReroll: () => void; busy: boolean }
export default function GBAnswering({ onSubmitAnswer, onReroll, busy }: Props) {
  const s = useGuessBetrayalStore();
  const [answer, setAnswer] = useState('');
  const self = s.players.find(p => p.id === s.currentPlayerId);
  const spotlight = s.players.find(p => p.id === s.spotlightId);
  const isSpotlight = s.currentPlayerId === s.spotlightId;
  const submit = () => { if (answer.trim() && !self?.hasAnswered && !busy) onSubmitAnswer(answer.trim()); };
  return <div className="gb-layout">
    <div className="gb-header">
      <div className="gb-round">Round {s.currentRound} / {s.maxRounds}</div>
      <div className="gb-timer">{s.timeRemaining}s</div>
      <div className="gb-status">{s.players.filter(p => p.hasAnswered).length} / {s.players.length} answered</div>
    </div>
    <div className="gb-question-container"><div className="gb-question-card">
      <div className="gb-question-label">Spotlight: {spotlight?.name}</div>
      <div className="gb-question-text">{s.currentQuestion}</div>
    </div></div>
    <p className="gb-answer-prompt">{isSpotlight ? 'You are in the spotlight! Answer truthfully and secretly.' : `Pretend to be ${spotlight?.name}. Write a convincing fake answer in their voice.`}</p>
    {isSpotlight && <button className="btn btn-secondary" disabled={!s.canReroll || busy} onClick={onReroll}>Reroll prompt (once, before any submissions)</button>}
    {self?.hasAnswered ? <div className="gb-submitted-waiting"><h3>Answer submitted!</h3><p>{s.ownAnswer}</p><p>Waiting for the others…</p></div> :
      <div className="gb-answer-section">
        <textarea className="gb-answer-input" aria-label={isSpotlight ? 'Your truthful answer' : 'Your fake answer'} value={answer} maxLength={200} disabled={busy} autoFocus
          onChange={e => setAnswer(e.target.value)} onKeyDown={e => { if (!e.nativeEvent.isComposing && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }} placeholder={isSpotlight ? 'My real answer…' : `As ${spotlight?.name}, I would say…`} />
        <div className="gb-answer-footer"><span className="gb-char-count">{answer.length}/200</span>
          <button className="btn btn-primary" disabled={busy || !answer.trim()} onClick={submit}>Submit {isSpotlight ? 'Truth' : 'Bluff'}</button>
        </div>
      </div>}
  </div>;
}
