import type { IncomingMessage, ServerResponse } from 'node:http';
import { createClient } from '@supabase/supabase-js';
import { handleRequest } from '../server/guessBetrayalService.js';
import type { Repository, Request } from '../server/guessBetrayalService.js';

interface GBRequest extends IncomingMessage { body?: Request }
interface GBResponse extends ServerResponse { status: (code: number) => GBResponse; json: (body: unknown) => void }
export default async function handler(req: GBRequest, res: GBResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.status(405).json({ error: 'Method not allowed' }); return; }
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) { res.status(503).json({ error: 'Guess Betrayal needs its server database configuration. See docs/GUESS_BETRAYAL.md.' }); return; }
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const repo: Repository = {
    hostId: async room => {
      const { data, error } = await db.from('rooms').select('host_player_id').eq('code', room).maybeSingle();
      if (error) throw new Error('Room lookup unavailable.');
      return data?.host_player_id ?? null;
    },
    read: async room => {
      const { data, error } = await db.from('guess_betrayal_private_games').select('room_code,revision,state').eq('room_code', room).maybeSingle();
      if (error) throw new Error('Private game storage unavailable.');
      return data;
    },
    insert: async row => {
      const { error } = await db.from('guess_betrayal_private_games').insert(row);
      if (error && error.code !== '23505') throw new Error('Private game storage unavailable.');
      return !error;
    },
    replace: async (row, previous) => {
      const { data, error } = await db.from('guess_betrayal_private_games').update({ ...row, updated_at: new Date().toISOString() }).eq('room_code', row.room_code).eq('revision', previous).select('revision');
      if (error) throw new Error('Private game storage unavailable.');
      return !!data?.length;
    },
  };
  try { res.status(200).json(await handleRequest(repo, req.body!)); }
  catch (error) { res.status(409).json({ error: error instanceof Error ? error.message : 'Unable to sync game.' }); }
}
