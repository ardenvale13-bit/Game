// Shared hook for syncing simple turn-based board games via Supabase Realtime
// Host-authoritative: host owns game state, broadcasts to opponent after each move
import { useEffect, useRef, useCallback, useState } from 'react';
import { privateGameChannel } from '../lib/privateGameChannel';
import { boardKey, clearBoardState, saveBoardState } from '../lib/boardSession';
import type { BoardGame } from '../lib/boardSession';
import type { RealtimeChannel } from '@supabase/supabase-js';

interface UseBoardGameSyncOptions {
  game: BoardGame;
  roomCode: string;
  playerId: string;
  isHost: boolean;
}

interface BoardGameSync {
  isReady: boolean;
  // Host calls this after every state change to push to opponent
  broadcastState: (state: unknown) => void;
  // Send a move from client to host
  sendMove: (move: unknown) => void;
  // Latest state received (opponent's perspective)
  receivedState: unknown | null;
  // Latest move received (host's perspective)
  receivedMove: unknown | null;
  // Clear received move after processing
  clearMove: () => void;
  // Send force-end signal
  sendForceEnd: () => void;
  // Whether force-end was received
  forceEnded: boolean;
}

export function useBoardGameSync({ roomCode, playerId, isHost, game }: UseBoardGameSyncOptions): BoardGameSync {
  const channelRef = useRef<RealtimeChannel | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [receivedState, setReceivedState] = useState<unknown | null>(null);
  const [receivedMove, setReceivedMove] = useState<unknown | null>(null);
  const [forceEnded, setForceEnded] = useState(false);

  useEffect(() => {
    if (!roomCode || !playerId) return;

    const channel = privateGameChannel(`board:${game}:${roomCode}`, playerId, isHost);

    channel
      .on('broadcast', { event: 'board_state' }, ({ payload }) => {
        if (isHost) return;
        saveBoardState(roomCode, game, payload.state);
        setReceivedState(payload.state);
        setIsReady(true);
      })
      .on('broadcast', { event: 'board_request' }, () => {
        if (!isHost) return;
        const saved = sessionStorage.getItem(boardKey(roomCode, game));
        if (saved) channel.send({ type: 'broadcast', event: 'board_state', payload: { state: JSON.parse(saved) } });
      })
      .on('broadcast', { event: 'board_move' }, ({ payload }) => {
        if (!isHost) return;
        setReceivedMove(payload.move);
      })
      .on('broadcast', { event: 'board_force_end' }, () => {
        clearBoardState(roomCode, game);
        setForceEnded(true);
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setIsReady(isHost);
          if (!isHost) channel.send({ type: 'broadcast', event: 'board_request', payload: {} });
        } else setIsReady(false);
      });

    channelRef.current = channel;

    return () => {
      channel.unsubscribe();
      channelRef.current = null;
      setIsReady(false);
    };
  }, [roomCode, playerId, isHost, game]);

  const broadcastState = useCallback((state: unknown) => {
    if (!isHost) return;
    saveBoardState(roomCode, game, state);
    channelRef.current?.send({
      type: 'broadcast',
      event: 'board_state',
      payload: { state, senderId: playerId },
    });
  }, [playerId, roomCode, game, isHost]);

  const sendMove = useCallback((move: unknown) => {
    channelRef.current?.send({
      type: 'broadcast',
      event: 'board_move',
      payload: { move, senderId: playerId },
    });
  }, [playerId]);

  const clearMove = useCallback(() => {
    setReceivedMove(null);
  }, []);

  const sendForceEnd = useCallback(() => {
    clearBoardState(roomCode, game);
    channelRef.current?.send({
      type: 'broadcast',
      event: 'board_force_end',
      payload: {},
    });
  }, [roomCode, game]);

  return { isReady, broadcastState, sendMove, receivedState, receivedMove, clearMove, sendForceEnd, forceEnded };
}
