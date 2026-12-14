import { supabase } from './supabase';
import useLobbyStore from '../store/lobbyStore';
import { createPrivateGameChannel } from './privateChannel';

type Payload = Record<string, unknown>;
export function privateGameChannel(topic: string, playerId: string, isHost: boolean, project?: (event: string, payload: Payload, recipient: string) => Payload | null) {
  const raw = supabase.channel(`private-v1:${topic}`, { config: { broadcast: { self: false } } });
  return createPrivateGameChannel(topic, playerId, isHost, raw, () => useLobbyStore.getState().players, project);
}
