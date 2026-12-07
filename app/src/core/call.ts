// A Receipts call, end to end: what the caller writes, what goes on chain, and who can read it when.
//
//   plaintext  {token, long, target, stop, horizon, note, nonce}       (JSON)
//   salt       keccak256(nonce || note)  -> the note is bound to the on-chain commitment too
//   commitment keccak256("RECEIPTS/v1", caller, token, long, target, stop, horizon, salt)   (same as the contract)
//   sealedCall tlock(revealRound, K) || AES-GCM(K, plaintext)          -> public opens it at revealRound
//   keyWraps   ephX25519 || n x (follower address, AES-GCM(ECDH(eph, followerKey), K))  -> subscribers open it now
import { encodePacked, keccak256, toBytes, toHex, bytesToHex, hexToBytes, type Hex, type Address } from "viem";
import { x25519 } from "@noble/curves/ed25519";
import { sha256 } from "@noble/hashes/sha256";
import { lockToRound, openLocked, type DrandInfo, QUICKNET } from "./drand";

export type CallBody = { token: number; long: boolean; target: number; stop: number; horizon: number; note: string; nonce: Hex };
const te = new TextEncoder(), td = new TextDecoder();
const subtle = globalThis.crypto.subtle;
const rand = (n: number) => globalThis.crypto.getRandomValues(new Uint8Array(n));

export const saltOf = (b: Pick<CallBody, "nonce" | "note">) => keccak256(encodePacked(["bytes32", "string"], [b.nonce, b.note]));
export function commitmentOf(caller: Address, b: CallBody): Hex {
  return keccak256(encodePacked(
    ["string", "address", "uint8", "bool", "uint32", "uint32", "uint32", "bytes32"],
    ["RECEIPTS/v1", caller, b.token, b.long, b.target, b.stop, b.horizon, saltOf(b)]));
}

async function gcm(key: Uint8Array, data: Uint8Array, iv: Uint8Array, open = false) {
  const k = await subtle.importKey("raw", key as BufferSource, "AES-GCM", false, [open ? "decrypt" : "encrypt"]);
  return new Uint8Array(await (open ? subtle.decrypt : subtle.encrypt).call(subtle, { name: "AES-GCM", iv: iv as BufferSource }, k, data as BufferSource));
}

// ---------- sealedCall: [u16 len][tlock armored K][12 iv][ciphertext] ----------
export async function sealBody(b: CallBody, revealRound: number, info: DrandInfo = QUICKNET) {
  const K = rand(32), iv = rand(12);
  const ct = await gcm(K, te.encode(JSON.stringify(b)), iv);
  const locked = te.encode(await lockToRound(revealRound, K, info));
  const out = new Uint8Array(2 + locked.length + 12 + ct.length);
  new DataView(out.buffer).setUint16(0, locked.length);
  out.set(locked, 2); out.set(iv, 2 + locked.length); out.set(ct, 14 + locked.length);
  return { sealed: toHex(out), K };
}
function splitSealed(sealed: Hex) {
  const b = hexToBytes(sealed), n = new DataView(b.buffer, b.byteOffset).getUint16(0);
  return { armored: td.decode(b.slice(2, 2 + n)), iv: b.slice(2 + n, 14 + n), ct: b.slice(14 + n) };
}
export async function openWithKey(sealed: Hex, K: Uint8Array): Promise<CallBody> {
  const { iv, ct } = splitSealed(sealed);
  return JSON.parse(td.decode(await gcm(K, ct, iv, true)));
}
/** The public path: works only once drand has signed the reveal round. */
export async function openWithBeacon(sealed: Hex, source: (round: number) => Promise<string | null>, info: DrandInfo = QUICKNET) {
  const K = await openLocked(splitSealed(sealed).armored, source, info);
  return { body: await openWithKey(sealed, K), K };
}

// ---------- follower keys: an X25519 key derived from one wallet signature, so it survives a new device ----------
export const FOLLOWER_KEY_MESSAGE = "Receipts follower key v1\n\nSigning this creates the key that lets you read calls from callers you subscribe to. It costs nothing and moves no funds.";
export function followerSecretFromSignature(sig: Hex) { return sha256(hexToBytes(sig)); }
export const followerPublic = (secret: Uint8Array) => toHex(x25519.getPublicKey(secret));

// ---------- keyWraps: [32 eph][n x (20 addr, 12 iv, 48 wrapped)] ----------
const WRAP = 20 + 12 + 48;
const kek = (shared: Uint8Array, eph: Uint8Array) => sha256(new Uint8Array([...te.encode("RECEIPTS/wrap/v1"), ...eph, ...shared]));
export async function wrapKey(K: Uint8Array, to: { addr: Address; key: Hex }[]) {
  const e = x25519.utils.randomPrivateKey(), E = x25519.getPublicKey(e);
  const out = new Uint8Array(32 + WRAP * to.length);
  out.set(E, 0);
  for (let i = 0; i < to.length; i++) {
    const iv = rand(12), w = await gcm(kek(x25519.getSharedSecret(e, hexToBytes(to[i].key)), E), K, iv);
    const at = 32 + WRAP * i;
    out.set(hexToBytes(to[i].addr), at); out.set(iv, at + 20); out.set(w, at + 32);
  }
  return toHex(out);
}
export async function unwrapKey(wraps: Hex, me: Address, secret: Uint8Array): Promise<Uint8Array | null> {
  const b = hexToBytes(wraps);
  if (b.length < 32) return null;
  const E = b.slice(0, 32), mine = me.toLowerCase();
  for (let at = 32; at + WRAP <= b.length; at += WRAP) {
    if (bytesToHex(b.slice(at, at + 20)).toLowerCase() !== mine) continue;
    try { return await gcm(kek(x25519.getSharedSecret(secret, E), E), b.slice(at + 32, at + WRAP), b.slice(at + 20, at + 32), true); }
    catch { return null; }
  }
  return null;
}

export function newBody(p: Omit<CallBody, "nonce">): CallBody { return { ...p, nonce: toHex(rand(32)) }; }
/** same rule as the score chip: floor(reward * 64 / risk), capped at 10R; in 1/64 R */
export const winPoints = (entry: number, target: number, stop: number) =>
  Math.min(640, Math.floor((Math.abs(target - entry) * 64) / Math.abs(stop - entry)));
export { toBytes };
