import { useCallback, useEffect, useRef, useState } from 'react';
import useGuessBetrayalStore from '../games/guess-betrayal/guessBetrayalStore';
import useLobbyStore from '../store/lobbyStore';
import type { Command, GBView } from '../../server/guessBetrayal';
import type { Request } from '../../server/guessBetrayalService';

// Private HTTP snapshots replace public Realtime answer broadcasts.
export function useGuessBetrayalSync(roomCode: string, playerId: string, isHost: boolean) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const joined = useRef(false);
  const request = useCallback((action: Request['action'], command?: Command) => {
    const clickedState = useGuessBetrayalStore.getState();
    const context = { gameId: clickedState.gameId, round: clickedState.currentRound, promptVersion: clickedState.promptVersion };
    const task = async () => {
      const tokenKey = `gb-secret:${roomCode}:${playerId}`;
      let token = sessionStorage.getItem(tokenKey);
      if (!token) {
        token = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('');
        sessionStorage.setItem(tokenKey, token);
      }
      const runKey = `gb-run:${roomCode}`;
      let runId = sessionStorage.getItem(runKey);
      if (isHost && !runId) { runId = crypto.randomUUID(); sessionStorage.setItem(runKey, runId); }
      const lobby = useLobbyStore.getState();
      const body: Request = { roomCode, playerId, token, action, command,
        ...context,
        ...(action === 'join' && isHost ? { runId: runId!, roster: lobby.players, rounds: lobby.roundCount, category: lobby.gbCategory as Request['category'] } : {}),
      };
      const response = await fetch('/api/guess-betrayal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10000) });
      const result = await response.json() as { error?: string; accepted: boolean; view: GBView };
      if (!response.ok) {
        if (result.error === 'Session not registered.') joined.current = false;
        throw new Error(result.error || 'Unable to sync Guess Betrayal.');
      }
      if (alive.current) {
        useGuessBetrayalStore.setState({ ...result.view, currentPlayerId: playerId });
        setError(result.accepted ? '' : 'That action is no longer available. Check the current round and try again.');
      }
      joined.current = true;
      return result.accepted;
    };
    const pending = queue.current.then(task);
    queue.current = pending.catch(() => {});
    return pending;
  }, [roomCode, playerId, isHost]);
  useEffect(() => {
    alive.current = true; joined.current = false;
    let running = false;
    const sync = async () => {
      if (running) return;
      running = true;
      try { await request(joined.current ? 'sync' : 'join'); }
      catch (e) { if (alive.current) setError(e instanceof Error ? e.message : 'Connection lost. Retrying…'); }
      finally { running = false; }
    };
    void sync();
    const timer = setInterval(() => void sync(), 1000);
    return () => { alive.current = false; clearInterval(timer); };
  }, [request]);
  const send = useCallback(async (command: Command) => {
    setBusy(true);
    try { return await request('command', command); }
    catch (e) { setError(e instanceof Error ? e.message : 'Submission failed. Please retry.'); return false; }
    finally { setBusy(false); }
  }, [request]);
  return { send, error, busy };
}
