// drand quicknet: round <-> time, beacon checks, and tlock with a beacon source we choose
// (X Layer first, so a DeWEB page never has to leave the chain; drand's HTTP API as a fallback).
import { timelockEncrypt, timelockDecrypt, Buffer } from "tlock-js";
import { bls12_381 as bls } from "@noble/curves/bls12-381";
import { sha256 } from "@noble/hashes/sha256";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils";

export type DrandInfo = { public_key: string; period: number; genesis_time: number; hash: string; groupHash: string; schemeID: string; metadata: { beaconID: string } };
export const QUICKNET: DrandInfo = {
  public_key: "83cf0f2896adee7eb8b5f01fcad3912212c437e0073e911fb90022d3e760183c8c4b450b6a0a6c3ac6a5776a2d1064510d1fec758c921cc22b0e17e63aaf4bcb5ed66304de9cf809bd274ca73bab4af5a6e9c76a4bc09e76eae8991ef5ece45a",
  period: 3, genesis_time: 1692803367,
  hash: "52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971",
  groupHash: "f477d5c89f21a17c863a7f937c6a6d15859414d2be09cd448d4279af331c5d3e",
  schemeID: "bls-unchained-g1-rfc9380", metadata: { beaconID: "quicknet" },
};
const DST = "BLS_SIG_BLS12381G1_XMD:SHA-256_SSWU_RO_NUL_";
const strip = (h: string) => h.replace(/^0x/, "");

export const roundAt = (unixSec: number, info = QUICKNET) => Math.floor((unixSec - info.genesis_time) / info.period) + 1;
export const roundTime = (round: number, info = QUICKNET) => info.genesis_time + (round - 1) * info.period;

function roundMessage(round: number) {
  const m = new Uint8Array(8); new DataView(m.buffer).setBigUint64(0, BigInt(round));
  return sha256(m);
}
/** true when sig is the group's signature on this round, i.e. the one key that opens papers locked to it. */
export function verifyBeacon(round: number, sigHex: string, info = QUICKNET) {
  try { return bls.verifyShortSignature(strip(sigHex), bls.G1.hashToCurve(roundMessage(round), { DST }) as any, info.public_key); }
  catch { return false; }
}
export const randomnessOf = (sigHex: string) => "0x" + bytesToHex(sha256(hexToBytes(strip(sigHex))));

type SigSource = (round: number) => Promise<string | null>;
function client(info: DrandInfo, source: SigSource) {
  return {
    options: { disableBeaconVerification: false, noCache: true, chainVerificationParams: { chainHash: info.hash, publicKey: info.public_key } },
    chain: () => ({ baseUrl: "sealed", info: async () => info }),
    latest: async () => { throw new Error("not used"); },
    get: async (round: number) => {
      const sig = await source(round);
      if (!sig) throw new Error(`round ${round} has not been released yet`);
      if (!verifyBeacon(round, sig, info)) throw new Error(`the signature offered for round ${round} is not drand's`);
      return { round, signature: strip(sig), randomness: strip(randomnessOf(sig)) };
    },
  } as any;
}
/** Lock bytes until a drand round. Needs only the group's public key: works offline, before anyone can open it. */
export async function lockToRound(round: number, data: Uint8Array, info = QUICKNET) {
  return timelockEncrypt(round, Buffer.from(data), client(info, async () => null));
}
export async function openLocked(armored: string, source: SigSource, info = QUICKNET) {
  return new Uint8Array(await timelockDecrypt(armored, client(info, source)));
}
/** round number a tlock file is locked to (read from its age header). */
export function lockedRound(armored: string): number {
  const body = armored.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const text = new TextDecoder().decode(Uint8Array.from(atob(body), (c) => c.charCodeAt(0)));
  const m = text.match(/-> tlock (\d+) /);
  if (!m) throw new Error("not a tlock file");
  return Number(m[1]);
}
/** drand's public HTTP API: only a fallback, the X Layer copy of the beacon comes first. */
export const httpSource = (info = QUICKNET, base = "https://api.drand.sh"): SigSource => async (round) => {
  const r = await fetch(`${base}/${info.hash}/public/${round}`);
  if (!r.ok) return null;
  return (await r.json()).signature;
};
