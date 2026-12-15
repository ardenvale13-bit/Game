// Pictionary Multiplayer Sync via Supabase Realtime
// Host-authoritative: host runs game logic, broadcasts state to all clients
import { useEffect, useRef, useCallback, useState } from 'react';
import { privateGameChannel } from '../lib/privateGameChannel';
import { projectGamePayload } from '../lib/gamePrivacy';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { useGameStore } from '../store/gameStore';
import type { DrawCommand, ChatMessage, GamePhase, Player } from '../store/gameStore';

interface UsePictionarySyncOptions {
  roomCode: string | null;
  playerId: string | null;
  isHost: boolean;
  onForceEnd?: () => void;
}

export function usePictionarySync({ roomCode, playerId, isHost, onForceEnd }: UsePictionarySyncOptions) {
  const channelRef = useRef<RealtimeChannel | null>(null);
  const [isReady, setIsReady] = useState(false);
  const store = useGameStore;

  const pending = useRef<DrawCommand[]>([]);
  const flushTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cancelBatch = useCallback(() => {
    clearTimeout(flushTimer.current);
    flushTimer.current = undefined;
    pending.current = [];
  }, []);

  // Subscribe to game channel
  useEffect(() => {
    if (!roomCode || !playerId) return;

    setIsReady(false);

    const channel = privateGameChannel(`game:pictionary:${roomCode}`, playerId, isHost, (event, payload, recipient) =>
      isHost ? projectGamePayload('pictionary', event, payload, recipient, store.getState()) : payload);

    // --- FORCE END EVENT (all clients listen) ---
    channel.on('broadcast', { event: 'pict_force_end' }, () => {
      if (onForceEnd) onForceEnd();
    });

    // --- DRAWING EVENTS (all clients listen) ---
    const isCurrentDrawing = (payload: { round: number; senderId: string }) => {
      const state = store.getState();
      return state.phase === 'drawing' && state.currentRound === payload.round &&
        state.getCurrentDrawer()?.id === payload.senderId;
    };
    channel.on('broadcast', { event: 'draw' }, ({ payload }) => {
      if (!payload || !isCurrentDrawing(payload) || !Array.isArray(payload.commands)) return;
      store.setState(s => ({ drawCommands: [...s.drawCommands, ...payload.commands] }));
    });

    channel.on('broadcast', { event: 'clear_canvas' }, ({ payload }) => {
      if (payload && isCurrentDrawing(payload)) store.getState().clearCanvas();
    });

    channel.on('broadcast', { event: 'canvas_snapshot' }, ({ payload }) => {
      if (payload && isCurrentDrawing(payload) && Array.isArray(payload.commands)) {
        store.getState().setDrawCommands(payload.commands);
      }
    });

    // Every client listens for processed chat and guess results. Keeping these
    // outside the host/non-host branches prevents messages disappearing if a
    // player's role changes after reconnecting or host migration.
    channel.on('broadcast', { event: 'chat_message' }, ({ payload }) => {
      if (!payload) return;
      const msg = payload as ChatMessage;
      const existing = store.getState().messages;
      if (!existing.find(m => m.id === msg.id)) {
        store.setState({ messages: [...existing, msg] });
      }
    });

    channel.on('broadcast', { event: 'guess_result' }, ({ payload }) => {
      if (!payload) return;
      const { playerId: guesserId, isCorrect, score } = payload as {
        playerId: string;
        isCorrect: boolean;
        score: number;
      };
      if (isCorrect) {
        store.getState().updatePlayer(guesserId, {
          score,
          hasGuessedCorrectly: true,
        });
      }
    });

    // --- GAME STATE EVENTS (non-host clients listen) ---
    if (!isHost) {
      channel.on('broadcast', { event: 'game_state' }, ({ payload }) => {
        if (!payload) return;
        const state = payload as {
          phase: GamePhase;
          currentRound: number;
          totalRounds: number;
          currentDrawerIndex: number;
          wordHint: string;
          timeRemaining: number;
          currentWord: string | null;
          drawCommands?: DrawCommand[];
          players: Player[];
        };

        // Apply state updates
        const local = store.getState();
        if (state.currentRound < local.currentRound) return;
        const reset = state.currentRound !== local.currentRound || state.phase !== local.phase;
        if (reset) cancelBatch();
        store.setState({
          phase: state.phase,
          currentRound: state.currentRound,
          totalRounds: state.totalRounds,
          currentDrawerIndex: state.currentDrawerIndex,
          wordHint: state.wordHint,
          timeRemaining: state.timeRemaining,
          currentWord: state.currentWord,
          ...(reset || state.drawCommands ? {
            drawCommands: state.drawCommands ?? [],
            canvasRevision: local.canvasRevision + 1,
          } : {}),
          ...(state.currentRound !== local.currentRound ? { messages: [] } : {}),
          players: state.players,
        });
      });

      // Word options for drawer
      channel.on('broadcast', { event: 'word_options' }, ({ payload }) => {
        if (!payload) return;
        const { targetPlayerId, words } = payload as { targetPlayerId: string; words: Array<{ text: string; difficulty: 'easy' | 'medium' | 'hard' }> };
        if (targetPlayerId === playerId) {
          store.setState({ wordOptions: words });
        }
      });

      // Round end — reveal word
      channel.on('broadcast', { event: 'round_end' }, ({ payload }) => {
        if (!payload) return;
        store.setState({
          currentWord: (payload as { word: string }).word,
          drawCommands: [],
          canvasRevision: store.getState().canvasRevision + 1,
          phase: 'round-end',
        });
      });
    }

    // --- HOST LISTENERS ---
    if (isHost) {
      // Host validates guesses from other players
      channel.on('broadcast', { event: 'submit_guess' }, ({ payload }) => {
        if (!payload || payload.round !== store.getState().currentRound) return;
        const { senderId, playerName, guess } = payload as {
          senderId: string;
          playerName: string;
          guess: string;
        };
        const messageCountBefore = store.getState().messages.length;

        // Host validates the guess
        const isCorrect = store.getState().submitGuess(senderId, playerName, guess);

        // Broadcast the result
        if (isCorrect) {
          const player = store.getState().players.find(p => p.id === senderId);
          channel.send({
            type: 'broadcast',
            event: 'guess_result',
            payload: {
              playerId: senderId,
              isCorrect: true,
              score: player?.score || 0, // absolute total score
            },
          });
        }

        // Broadcast chat message
        const messages = store.getState().messages;
        const latestMsg = messages[messages.length - 1];
        if (messages.length > messageCountBefore && latestMsg) {
          channel.send({
            type: 'broadcast',
            event: 'chat_message',
            payload: latestMsg,
          });
        }
      });

      // Host listens for word selection from non-host drawer
      channel.on('broadcast', { event: 'select_word' }, ({ payload }) => {
        if (!payload) return;
        const { word } = payload as { word: string };
        store.getState().selectWord(word);
      });

      // Host responds to state requests from newly connected clients
      channel.on('broadcast', { event: 'request_state' }, ({ payload }) => {
        if (!payload?.senderId) return;
        // Reply only to the reconnecting player.
        const state = store.getState();
        if (state.phase === 'lobby') return; // Game hasn't started yet

        channel.send({
          type: 'broadcast',
          event: 'game_state',
          payload: {
            phase: state.phase,
            currentRound: state.currentRound,
            totalRounds: state.totalRounds,
            currentDrawerIndex: state.currentDrawerIndex,
            wordHint: state.wordHint,
            timeRemaining: state.timeRemaining,
            currentWord: state.currentWord,
            targetPlayerId: payload.senderId,
            drawCommands: state.drawCommands,
            players: state.players,
          },
        });

        // Also send word options if in word selection and drawer is non-host
        if (state.phase === 'word-selection') {
          const drawer = state.players[state.currentDrawerIndex];
          if (drawer && !drawer.isHost && state.wordOptions.length > 0) {
            channel.send({
              type: 'broadcast',
              event: 'word_options',
              payload: { targetPlayerId: drawer.id, words: state.wordOptions },
            });
          }
        }
      });
    }

    // Subscribe WITH callback — only set channel ref after confirmed connected
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        channelRef.current = channel;
        setIsReady(true);

        // Non-host: request current game state in case we missed initial broadcasts
        if (!isHost) {
          channel.send({
            type: 'broadcast',
            event: 'request_state',
            payload: { senderId: playerId },
          });
        }
      }
    });

    return () => {
      cancelBatch();
      channel.unsubscribe();
      channelRef.current = null;
      setIsReady(false);
    };
  }, [roomCode, playerId, isHost]);

  // --- BROADCAST HELPERS ---

  // Host broadcasts full game state
  const broadcastGameState = useCallback(() => {
    const channel = channelRef.current;
    if (!channel || !isHost) return;

    const state = store.getState();
    channel.send({
      type: 'broadcast',
      event: 'game_state',
      payload: {
        phase: state.phase,
        currentRound: state.currentRound,
        totalRounds: state.totalRounds,
        currentDrawerIndex: state.currentDrawerIndex,
        wordHint: state.wordHint,
        timeRemaining: state.timeRemaining,
        currentWord: state.currentWord,
        players: state.players,
      },
    });
  }, [isHost]);

  // Paint immediately on the drawer. Send ordered points together at most 15 times/sec.
  const broadcastDraw = useCallback((command: DrawCommand) => {
    const round = store.getState().currentRound;
    pending.current.push(command);
    if (flushTimer.current !== undefined) return;
    flushTimer.current = setTimeout(() => {
      const commands = pending.current;
      cancelBatch();
      const state = store.getState();
      if (state.phase !== 'drawing' || state.currentRound !== round) return;
      channelRef.current?.send({ type: 'broadcast', event: 'draw', payload: { senderId: playerId, round, commands } });
    }, 67);
  }, [cancelBatch, playerId]);

  const broadcastClearCanvas = useCallback(() => {
    cancelBatch();
    channelRef.current?.send({ type: 'broadcast', event: 'clear_canvas',
      payload: { senderId: playerId, round: store.getState().currentRound } });
  }, [cancelBatch, playerId]);

  // Submit guess (from non-host non-drawer players)
  const broadcastGuess = useCallback((playerName: string, guess: string) => {
    const channel = channelRef.current;
    if (!channel || !playerId) return;
    channel.send({
      type: 'broadcast',
      event: 'submit_guess',
      payload: { senderId: playerId, playerName, guess, round: store.getState().currentRound },
    });
  }, [playerId]);

  // Broadcast word options to drawer
  const broadcastWordOptions = useCallback((targetPlayerId: string, words: Array<{ text: string; difficulty: 'easy' | 'medium' | 'hard' }>) => {
    const channel = channelRef.current;
    if (!channel || !isHost) return;
    channel.send({
      type: 'broadcast',
      event: 'word_options',
      payload: { targetPlayerId, words },
    });
  }, [isHost]);

  // Drawer selects word (non-host drawer sends to host)
  const broadcastWordSelection = useCallback((word: string) => {
    const channel = channelRef.current;
    if (!channel) return;
    channel.send({
      type: 'broadcast',
      event: 'select_word',
      payload: { word },
    });
  }, []);

  // Broadcast round end with word reveal
  const broadcastRoundEnd = useCallback((word: string) => {
    const channel = channelRef.current;
    if (!channel || !isHost) return;
    channel.send({
      type: 'broadcast',
      event: 'round_end',
      payload: { word },
    });
  }, [isHost]);

  // Broadcast chat message
  const broadcastChatMessage = useCallback((message: ChatMessage) => {
    const channel = channelRef.current;
    if (!channel) return;
    channel.send({
      type: 'broadcast',
      event: 'chat_message',
      payload: message,
    });
  }, []);

  const broadcastSnapshot = useCallback((commands: DrawCommand[]) => {
    cancelBatch();
    channelRef.current?.send({ type: 'broadcast', event: 'canvas_snapshot',
      payload: { senderId: playerId, round: store.getState().currentRound, commands } });
  }, [cancelBatch, playerId]);

  const broadcastForceEnd = useCallback(() => {
    const channel = channelRef.current;
    if (!channel) return;
    channel.send({
      type: 'broadcast',
      event: 'pict_force_end',
      payload: {},
    });
  }, []);

  return {
    isReady,
    broadcastGameState,
    broadcastDraw,
    broadcastClearCanvas,
    broadcastGuess,
    broadcastWordOptions,
    broadcastWordSelection,
    broadcastRoundEnd,
    broadcastChatMessage,
    broadcastSnapshot,
    broadcastForceEnd,
    channel: channelRef,
  };
}
