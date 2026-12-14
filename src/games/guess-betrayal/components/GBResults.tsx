import useGuessBetrayalStore from '../guessBetrayalStore';
export default function GBResults() {
  const s = useGuessBetrayalStore();
  const name = (id: string) => s.players.find(p => p.id === id)?.name ?? 'Departed player';
  return <div className="gb-layout">
    <div className="gb-header"><div className="gb-round">Round {s.currentRound} / {s.maxRounds}</div><div className="gb-timer">Reveal · {s.timeRemaining}s</div></div>
    <div className="gb-question-reminder">Spotlight: {name(s.spotlightId)} · {s.currentQuestion}</div>
    {s.voidReason ? <div role="status" className="gb-round-score">{s.voidReason}</div> : <>
      <div className="gb-reveals">{s.shuffledAnswers.map(a => {
        const authorId = 'playerId' in a ? a.playerId : '';
        const real = authorId === s.spotlightId;
        const voters = Object.entries(s.votes).filter(([, answerId]) => answerId === a.id).map(([id]) => name(id));
        return <div key={a.id} className={`gb-reveal-card ${real ? '' : 'betrayal'}`}>
          <div className="gb-reveal-answer">“{a.text}”</div>
          <div className="gb-reveal-author">{real ? `✓ The real answer — ${name(authorId)}` : `Bluff by ${name(authorId)}`}</div>
          <div className="gb-reveal-guessers">{real ? 'Guessed correctly' : 'Fooled'}: {voters.join(', ') || 'Nobody'}{!real && voters.length > 0 && ` (+${voters.length} to ${name(authorId)})`}</div>
        </div>;
      })}</div>
      <div className="gb-round-score">{s.players.map(p => <p key={p.id}>{p.name}: +{p.roundScore} points {p.id === s.spotlightId ? '(spotlight)' : ''}</p>)}</div>
    </>}
    <p className="gb-status">Next round soon…</p>
  </div>;
}
