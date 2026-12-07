// Proves tlock encrypt/decrypt with a local key in drand quicknet's scheme (bls-unchained-g1-rfc9380),
// because this sandbox cannot reach api.drand.sh. Same code path the candidate app uses.
import { timelockEncrypt, timelockDecrypt, Buffer } from "tlock-js";
import { bls12_381 as bls } from "@noble/curves/bls12-381";
import { sha256 } from "@noble/hashes/sha256";
import { bytesToHex } from "@noble/hashes/utils";

const DST = "BLS_SIG_BLS12381G1_XMD:SHA-256_SSWU_RO_NUL_";
const sk = bls.utils.randomPrivateKey();
const pk = bls.getPublicKey(sk); // G1 by default -> we need G2 pk for short sigs
const pkG2 = bls.G2.ProjectivePoint.BASE.multiply(bls.G1.normPrivateKeyToScalar(sk)).toRawBytes(true);
const info = { public_key: bytesToHex(pkG2), period: 3, genesis_time: 1692803367, hash: "local", groupHash: "x", schemeID: "bls-unchained-g1-rfc9380", metadata: { beaconID: "local" } };

function sign(round: number) {
  const m = new Uint8Array(8); new DataView(m.buffer).setBigUint64(0, BigInt(round));
  const H = bls.G1.hashToCurve(sha256(m), { DST }) as any;
  return bytesToHex(H.multiply(bls.G1.normPrivateKeyToScalar(sk)).toRawBytes(true));
}
let released = 0;
const client: any = {
  options: { disableBeaconVerification: false, noCache: true },
  chain: () => ({ baseUrl: "local", info: async () => info }),
  latest: async () => ({ round: released, randomness: "", signature: sign(released) }),
  get: async (r: number) => { if (r > released) throw new Error("round not yet released"); const s = sign(r); return { round: r, signature: s, randomness: bytesToHex(sha256(Buffer.from(s, "hex"))) }; },
};

const ROUND = 1000;
const paper = Buffer.from(JSON.stringify({ q: "A body moves with v = 3t^2...", opts: ["6 m/s²", "3", "9", "12"] }));
const ct = await timelockEncrypt(ROUND, paper, client);
console.log("ciphertext bytes", ct.length);
released = 999;
try { await timelockDecrypt(ct, client); console.log("FAIL: opened early"); process.exit(1); } catch (e: any) { console.log("early open refused:", e.message.slice(0, 60)); }
// wrong signature must not open it
const bad = { ...client, get: async (r: number) => ({ round: r, signature: sign(r + 1) }) };
released = 1000;
try { await timelockDecrypt(ct, bad); console.log("FAIL: wrong sig opened"); process.exit(1); } catch (e: any) { console.log("wrong signature refused:", e.message.slice(0, 60)); }
const out = await timelockDecrypt(ct, client);
console.log("opened at round", ROUND, "->", out.toString().slice(0, 40), out.equals(paper) ? "OK" : "MISMATCH");
