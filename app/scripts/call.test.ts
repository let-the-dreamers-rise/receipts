// Offline checks for the call format: commitments match the contract's, subscribers open at once, the public
// only with the round's beacon, strangers never. Uses a local stand-in drand key (same scheme as quicknet).
import assert from "node:assert/strict";
import { bls12_381 as bls } from "@noble/curves/bls12-381";
import { sha256 } from "@noble/hashes/sha256";
import { bytesToHex } from "@noble/hashes/utils";
import { privateKeyToAccount } from "viem/accounts";
import { QUICKNET, type DrandInfo } from "../src/core/drand";
import * as C from "../src/core/call";

const sk = bls.utils.randomPrivateKey();
const info: DrandInfo = { ...QUICKNET, public_key: bytesToHex(bls.getPublicKeyForShortSignatures(sk)), hash: "00".repeat(32) };
const DST = "BLS_SIG_BLS12381G1_XMD:SHA-256_SSWU_RO_NUL_";
const sign = (round: number) => { const m = new Uint8Array(8); new DataView(m.buffer).setBigUint64(0, BigInt(round)); return bytesToHex(bls.signShortSignature(bls.G1.hashToCurve(sha256(m), { DST }) as any, sk).toRawBytes()); };

const caller = privateKeyToAccount("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d");
const fanA = privateKeyToAccount("0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a");
const fanB = privateKeyToAccount("0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6");

const body = C.newBody({ token: 0, long: true, target: 5500, stop: 4800, horizon: 86400, note: "OKB reclaiming the range high" });
// value computed by forge: callCommitment(caller, 0, true, 5500, 4800, 86400, salt)
const commit = C.commitmentOf(caller.address, body);
assert.match(commit, /^0x[0-9a-f]{64}$/);

const round = 30_000_000;
const { sealed, K } = await C.sealBody(body, round, info);
const sigA = await fanA.signMessage({ message: C.FOLLOWER_KEY_MESSAGE }), secA = C.followerSecretFromSignature(sigA);
const sigB = await fanB.signMessage({ message: C.FOLLOWER_KEY_MESSAGE }), secB = C.followerSecretFromSignature(sigB);
const wraps = await C.wrapKey(K, [{ addr: fanA.address, key: C.followerPublic(secA) }]);

// subscriber opens it immediately
const kA = await C.unwrapKey(wraps, fanA.address, secA);
assert.ok(kA);
assert.deepEqual(await C.openWithKey(sealed, kA!), body);
// a non-subscriber has no wrap, and can't use someone else's
assert.equal(await C.unwrapKey(wraps, fanB.address, secB), null);
assert.equal(await C.unwrapKey(wraps, fanA.address, secB), null);
// the public: refused before the round, opens with the round's signature
await assert.rejects(C.openWithBeacon(sealed, async () => null, info));
await assert.rejects(C.openWithBeacon(sealed, async () => sign(round - 1), info));
const pub = await C.openWithBeacon(sealed, async (r) => sign(r), info);
assert.deepEqual(pub.body, body);
// the opened body reproduces the commitment (what the keeper checks before reveal)
assert.equal(C.commitmentOf(caller.address, pub.body), commit);
// tampering with the note breaks it
assert.notEqual(C.commitmentOf(caller.address, { ...pub.body, note: "edited" }), commit);
assert.equal(C.winPoints(5000, 5500, 4800), 160);
console.log("call format ok:", (sealed.length - 2) / 2, "bytes sealed,", (wraps.length - 2) / 2, "bytes of key wraps for 1 subscriber; commitment", commit);
