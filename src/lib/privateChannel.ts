import type { RealtimeChannel } from '@supabase/supabase-js';
import { newIdentity, open, peerKey, seal } from './privateMessages';
import type { PeerIdentity } from './privateMessages';

type Payload = Record<string, unknown>;
type Project = (event: string, payload: Payload, recipient: string) => Payload | null;
type Listener = (message: { payload: Payload }) => void;
const identities = new Map<string, Promise<PeerIdentity>>();
async function identityFor(id: string) {
  const saved = sessionStorage.getItem(`private-identity:${id}`);
  if (saved) {
    const jwk = JSON.parse(saved) as JsonWebKey;
    const privateKey = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']);
    const publicKey: JsonWebKey = { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, ext: true, key_ops: [] };
    return { privateKey, publicKey };
  }
  const identity = await newIdentity();
  sessionStorage.setItem(`private-identity:${id}`, JSON.stringify(await crypto.subtle.exportKey('jwk', identity.privateKey)));
  return identity;
}

// Existing accountless rooms trust the initial identity exchange. Pin peer keys
// within the tab; never send plaintext game payloads, even while connecting.
export function createPrivateGameChannel(topic: string, playerId: string, isHost: boolean, raw: RealtimeChannel, roster: () => { id: string; isHost: boolean }[], project: Project = (_e, p) => p): RealtimeChannel {
  const instance = crypto.randomUUID();
  const peers = new Map<string, { key: CryptoKey; instance: string }>();
  const listeners = new Map<string, Listener[]>();
  const received = new Set<string>();
  const incoming = new Map<string, Promise<void>>();
  let outgoing = Promise.resolve();
  let stopped = false;
  let closed = false;
  let closing: Promise<unknown> | undefined;
  let connected = false;
  let hostAcknowledged = false;
  let notified = false;
  let onStatus: ((status: string) => void) | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  if (!identities.has(playerId)) identities.set(playerId, identityFor(playerId));
  const identity = identities.get(playerId)!;
  const hostId = () => roster().find(p => p.isHost)?.id;
  const announce = async (hello = false) => {
    const keys = await identity;
    if (!stopped && connected) await raw.send({ type: 'broadcast', event: 'key', payload: { from: playerId, instance, publicKey: keys.publicKey, hello, known: [...peers].map(([id, peer]) => ({ id, instance: peer.instance })) } });
  };
  const ready = () => {
    if (!notified && connected && (isHost || (hostAcknowledged && peers.has(hostId() ?? '')))) { notified = true; onStatus?.('SUBSCRIBED'); }
  };
  raw.on('broadcast', { event: 'key' }, ({ payload }) => {
    const message = payload as { from: string; instance: string; publicKey: JsonWebKey; hello?: boolean; known?: {id: string; instance: string}[] };
    if (typeof message.instance !== 'string' || message.from === playerId || !roster().some(p => p.id === message.from)) return;
    void (async () => {
      const fingerprint = JSON.stringify({ kty: message.publicKey.kty, crv: message.publicKey.crv, x: message.publicKey.x, y: message.publicKey.y });
      const pinKey = `peer-key:${topic}:${message.from}`;
      const pin = sessionStorage.getItem(pinKey);
      if (pin && pin !== fingerprint) return;
      const key = peers.get(message.from)?.key ?? await peerKey(await identity, message.publicKey);
      if (stopped) return;
      sessionStorage.setItem(pinKey, fingerprint);
      const fresh = peers.get(message.from)?.instance !== message.instance;
      peers.set(message.from, { key, instance: message.instance });
      if (message.from === hostId() && message.known?.some(peer => peer.id === playerId && peer.instance === instance)) hostAcknowledged = true;
      if (fresh || message.hello) await announce();
      ready();
    })().catch(() => {});
  });
  raw.on('broadcast', { event: 'packet' }, ({ payload }) => {
    const wire = (Array.isArray(payload?.packets)
      ? payload.packets.find((packet: Payload) => packet?.to === playerId)
      : payload) as { from: string; to: string; fromInstance: string; toInstance: string; iv: string; bytes: string };
    if (!wire || wire.to !== playerId || wire.toInstance !== instance || wire.fromInstance !== peers.get(wire.from)?.instance) return;
    const task = async () => {
      const decoded = await open(peers.get(wire.from)!.key, `${topic}:${wire.from}:${wire.to}:${wire.fromInstance}:${wire.toInstance}`, wire) as { id: string; event: string; payload: Payload };
      if (stopped || wire.fromInstance !== peers.get(wire.from)?.instance || received.has(decoded.id)) return;
      const host = hostId();
      const drawing = ['draw', 'clear_canvas', 'canvas_snapshot'].includes(decoded.event);
      if (drawing && decoded.payload.senderId !== wire.from) return;
      if (!isHost && wire.from !== host && !drawing && decoded.event !== 'board_force_end') return;
      // A peer cannot submit a vote or answer using somebody else's public ID.
      if (wire.from !== host) for (const field of ['senderId', 'voterId', 'playerId', 'callerId', 'catcherId']) {
        if (decoded.payload[field] !== undefined && decoded.payload[field] !== wire.from) return;
      }
      received.add(decoded.id);
      if (received.size > 10000) received.delete(received.values().next().value!);
      for (const listener of listeners.get(decoded.event) ?? []) listener({ payload: decoded.payload });
    };
    const next = (incoming.get(wire.from) ?? Promise.resolve()).then(task).catch(() => {});
    incoming.set(wire.from, next);
  });
  const facade = {
    on(_type: string, filter: { event: string }, listener: Listener) {
      listeners.set(filter.event, [...(listeners.get(filter.event) ?? []), listener]); return facade;
    },
    subscribe(callback?: (status: string) => void) {
      onStatus = callback;
      raw.subscribe(status => {
        if (status === 'SUBSCRIBED') {
          connected = true; void announce(true); ready();
          clearInterval(timer);
          // Only retry an incomplete handshake. Rejoining sockets announce themselves.
          timer = setInterval(() => {
            if (!notified) void announce(true);
          }, 5000);
        } else { connected = false; notified = false; hostAcknowledged = false; onStatus?.(status); }
      });
      return facade;
    },
    send(message: { event: string; payload: Payload }) {
      if (stopped) return Promise.resolve('error' as const);
      const snapshot = structuredClone(message.payload);
      // Projection happens at send time, before a later round can change roles.
      const deliveries = [...peers].flatMap(([recipient, peer]) => {
        const drawing = ['draw', 'clear_canvas', 'canvas_snapshot', 'board_force_end'].includes(message.event);
        if (!isHost && recipient !== hostId() && !drawing) return [];
        if (typeof snapshot.targetPlayerId === 'string' && snapshot.targetPlayerId !== recipient) return [];
        const view = project(message.event, snapshot, recipient);
        return view ? [{ recipient, peer, view }] : [];
      });
      const task = async () => {
        const packets = await Promise.all(deliveries.map(async ({ recipient, peer, view }) => {
          const packet = await seal(peer.key, `${topic}:${playerId}:${recipient}:${instance}:${peer.instance}`, { id: crypto.randomUUID(), event: message.event, payload: view });
          return { from: playerId, to: recipient, fromInstance: instance, toInstance: peer.instance, ...packet };
        }));
        // One broadcast for small encrypted envelopes, still sealed per recipient.
        if (closed || !packets.length) return;
        if (packets.length > 1 && packets.reduce((sum, p) => sum + p.bytes.length, 0) < 48000) {
          await raw.send({ type: 'broadcast', event: 'packet', payload: { packets } });
        } else {
          for (const payload of packets) await raw.send({ type: 'broadcast', event: 'packet', payload });
        }
      };
      outgoing = outgoing.then(task).catch(() => {});
      return outgoing.then(() => 'ok' as const);
    },
    unsubscribe() {
      stopped = true; clearInterval(timer);
      // End-game callers navigate immediately. Flush their queued final message
      // before closing the socket, otherwise the remaining players get stranded.
      closing ??= outgoing.then(() => { closed = true; return raw.unsubscribe(); });
      return closing;
    },
  };
  return facade as unknown as RealtimeChannel;
}
