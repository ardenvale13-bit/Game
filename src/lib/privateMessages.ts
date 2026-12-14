export interface PeerIdentity { privateKey: CryptoKey; publicKey: JsonWebKey }
const encode = (bytes: Uint8Array) => btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''));
const decode = (text: string) => Uint8Array.from(atob(text), c => c.charCodeAt(0));
export async function newIdentity(): Promise<PeerIdentity> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']);
  return { privateKey: pair.privateKey, publicKey: await crypto.subtle.exportKey('jwk', pair.publicKey) };
}
export async function peerKey(identity: PeerIdentity, publicKey: JsonWebKey) {
  const key = await crypto.subtle.importKey('jwk', publicKey, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  return crypto.subtle.deriveKey({ name: 'ECDH', public: key }, identity.privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function seal(key: CryptoKey, context: string, payload: unknown) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(context) }, key, new TextEncoder().encode(JSON.stringify(payload)));
  return { iv: encode(iv), bytes: encode(new Uint8Array(bytes)) };
}
export async function open(key: CryptoKey, context: string, packet: { iv: string; bytes: string }): Promise<unknown> {
  const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: decode(packet.iv), additionalData: new TextEncoder().encode(context) }, key, decode(packet.bytes));
  return JSON.parse(new TextDecoder().decode(bytes));
}
