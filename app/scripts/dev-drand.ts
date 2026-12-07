// Local stand-in for api.drand.sh (this sandbox cannot reach it): a quicknet-scheme key that signs each round
// once its time has come, on the wall clock. Same JSON shape as drand's /public/{round}.
import { createServer } from "node:http";
import { writeFileSync, readFileSync, existsSync } from "node:fs";
import { bls12_381 as bls } from "@noble/curves/bls12-381";
import { sha256 } from "@noble/hashes/sha256";
const KEYF = process.env.KEYF ?? "/tmp/claude-0/dev-drand.json";
let sk: Uint8Array;
if (existsSync(KEYF)) sk = Uint8Array.from(Buffer.from(JSON.parse(readFileSync(KEYF, "utf8")).sk, "hex"));
else { sk = bls.utils.randomPrivateKey(); }
const s = bls.G1.normPrivateKeyToScalar(sk);
const pk = Buffer.from(bls.G2.ProjectivePoint.BASE.multiply(s).toRawBytes(true)).toString("hex");
const info = { public_key: pk, period: 3, genesis_time: 1692803367, hash: "de5d0000000000000000000000000000000000000000000000000000000000de", groupHash: "local", schemeID: "bls-unchained-g1-rfc9380", metadata: { beaconID: "dev" } };
writeFileSync(KEYF, JSON.stringify({ sk: Buffer.from(sk).toString("hex"), info }));
const DST = "BLS_SIG_BLS12381G1_XMD:SHA-256_SSWU_RO_NUL_";
const sign = (r: number) => { const m = new Uint8Array(8); new DataView(m.buffer).setBigUint64(0, BigInt(r)); return Buffer.from((bls.G1.hashToCurve(sha256(m), { DST }) as any).multiply(s).toRawBytes(true)).toString("hex"); };
createServer((req, res) => {
  res.setHeader("access-control-allow-origin", "*");
  const m = req.url?.match(/\/public\/(\d+)$/);
  if (!m) { res.writeHead(404); return res.end(); }
  const r = Number(m[1]);
  if (Date.now() / 1000 < info.genesis_time + (r - 1) * 3) { res.writeHead(425, { "content-type": "application/json" }); return res.end('{"error":"not yet"}'); }
  const sig = sign(r);
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify({ round: r, signature: sig, randomness: Buffer.from(sha256(Buffer.from(sig, "hex"))).toString("hex") }));
}).listen(8788, () => console.log("dev drand on :8788, key", KEYF));
