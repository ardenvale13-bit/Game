import { useState } from 'react';
import useGuessBetrayalStore from '../guessBetrayalStore';
interface Props { onVote: (answerId: string) => void; busy: boolean }
export default function GBGuessing({ onVote, busy }: Props) {
  const s = useGuessBetrayalStore();
  const [selected, setSelected] = useState('');
  const isSpotlight = s.currentPlayerId === s.spotlightId;
  const spotlight = s.players.find(p => p.id === s.spotlightId);
  const locked = isSpotlight || !!s.ownVote || busy;
  return <div className="gb-layout">
    <div className="gb-header"><div className="gb-round">Round {s.currentRound} / {s.maxRounds}</div><div className="gb-timer">{s.timeRemaining}s</div></div>
    <div className="gb-question-reminder">Spotlight: {spotlight?.name} · {s.currentQuestion}</div>
    <p className="gb-guess-instructions">{isSpotlight ? 'Watch the bluffs! You do not vote or earn points this round.' : s.ownVote ? 'Vote locked. Votes stay hidden until reveal.' : `Which ONE answer is really ${spotlight?.name}’s? You cannot choose your own bluff.`}</p>
    <div className="gb-answers-grid">{s.shuffledAnswers.map(a => {
      const own = a.id === s.ownAnswerId;
      return <button key={a.id} className={`gb-answer-card ${own ? 'own' : ''} ${selected === a.id || s.ownVote === a.id ? 'assigned' : ''}`} disabled={locked || own} aria-pressed={selected === a.id || s.ownVote === a.id} onClick={() => setSelected(a.id)}>
        <div className="gb-answer-text">{a.text}</div>{own && <div className="gb-answer-own-tag">Your {isSpotlight ? 'truth' : 'bluff'}</div>}
      </button>;
    })}</div>
    {!isSpotlight && <div className="gb-guess-footer"><button className="btn btn-primary btn-large" disabled={locked || !selected} onClick={() => onVote(selected)}>{s.ownVote ? 'Vote locked' : 'Lock In Vote'}</button></div>}
  </div>;
}
