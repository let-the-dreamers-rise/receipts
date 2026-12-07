// End to end on a local chain with the keeper running (sim prices, local drand stand-in):
// caller joins -> fan publishes a follower key and pays -> caller seals a call -> fan reads it at once ->
// a stranger can't -> the keeper opens it at the round -> the chip rules it -> the record updates.
//   RECEIPTS=0x… USD=0x… DRAND_INFO='…' npx tsx scripts/e2e-local.ts
import assert from "node:assert/strict";
import { createPublicClient, createWalletClient, http, type Hex, type Address } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { receiptsAbi, usdAbi } from "../src/core/abi.ts";
import * as C from "../src/core/call.ts";
import { roundAt, type DrandInfo } from "../src/core/drand.ts";

const RPC = "http://127.0.0.1:8545", KEEPER = "http://127.0.0.1:8787";
const RECEIPTS = process.env.RECEIPTS as Address, USD = process.env.USD as Address;
const INFO: DrandInfo = JSON.parse(process.env.DRAND_INFO!);
const chain = { id: 31337, name: "local", nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } };
const pc = createPublicClient({ chain, transport: http(RPC) });
const caller = privateKeyToAccount("0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6"); // anvil #3
const fan = privateKeyToAccount("0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a");    // anvil #4
const stranger = privateKeyToAccount("0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba"); // anvil #5
const w = (a: typeof caller) => createWalletClient({ account: a, chain, transport: http(RPC) });
const tx = async (a: typeof caller, address: Address, abi: any, functionName: string, args: unknown[]) => {
  const hash = await w(a).writeContract({ address, abi, functionName, args } as any);
  const r = await pc.waitForTransactionReceipt({ hash }); assert.equal(r.status, "success", functionName); return r;
};
const read = (fn: string, args: unknown[] = []) => pc.readContract({ address: RECEIPTS, abi: receiptsAbi, functionName: fn as any, args: args as any }) as Promise<any>;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const step = (s: string) => console.log(`${((Date.now() - t0) / 1000).toFixed(1).padStart(5)}s  ${s}`);

// 1. caller and fan
await tx(caller, RECEIPTS, receiptsAbi, "join", ["@onchain_ash", 25_000_000n]);
await tx(fan, USD, usdAbi, "faucet", []);
await tx(fan, USD, usdAbi, "approve", [RECEIPTS, 2n ** 255n]);
const fanSecret = C.followerSecretFromSignature(await fan.signMessage({ message: C.FOLLOWER_KEY_MESSAGE }));
await tx(fan, RECEIPTS, receiptsAbi, "setFollowerKey", [C.followerPublic(fanSecret)]);
await tx(fan, RECEIPTS, receiptsAbi, "subscribe", [caller.address, 1n]);
step(`fan subscribed: caller got ${Number(await pc.readContract({ address: USD, abi: usdAbi, functionName: "balanceOf", args: [caller.address] })) / 1e6} tUSDT, 10% to the treasury`);

// 2. wait for a snapshot, then seal a tight long on token 2 so the sim can hit it quickly
while (Number(await read("snapCount")) < 1) await sleep(500);
const snap = Number(await read("snapCount"));
const entry = Number(await read("priceAt", [BigInt(snap), 2n]));
const body = C.newBody({ token: 2, long: true, target: Math.round(entry * 1.004), stop: Math.round(entry * 0.97), horizon: 600, note: "OKB: tight range, expecting a push up" });
const revealRound = roundAt(Math.floor(Date.now() / 1000) + 12, INFO);
const { sealed, K } = await C.sealBody(body, revealRound, INFO);
const subs = [{ addr: fan.address, key: (await read("followerKey", [fan.address])) as Hex }];
const wraps = await C.wrapKey(K, subs);
const r = await tx(caller, RECEIPTS, receiptsAbi, "sealCall", [C.commitmentOf(caller.address, body), BigInt(revealRound), sealed, wraps]);
const c0 = await read("getCall", [0n]);
step(`call sealed in block ${r.blockNumber}: public at round ${revealRound}, entry = tape snapshot ${c0.snapAtSeal}`);

// 3. the fan opens it straight from the chain event; the stranger can't
const logs = await pc.getContractEvents({ address: RECEIPTS, abi: receiptsAbi, eventName: "CallSealed", fromBlock: r.blockNumber, toBlock: r.blockNumber });
const ev = (logs[0] as any).args;
const k = await C.unwrapKey(ev.keyWraps, fan.address, fanSecret);
assert.ok(k, "fan could not unwrap");
assert.deepEqual(await C.openWithKey(ev.sealedCall, k!), body);
step(`fan reads it at once: ${body.long ? "LONG" : "SHORT"} token ${body.token} target ${body.target} stop ${body.stop} "${body.note}"`);
const sSecret = C.followerSecretFromSignature(await stranger.signMessage({ message: C.FOLLOWER_KEY_MESSAGE }));
assert.equal(await C.unwrapKey(ev.keyWraps, stranger.address, sSecret), null);
await assert.rejects(C.openWithBeacon(ev.sealedCall, async () => null, INFO));
step("stranger: no key wrap, and the time-lock refuses before the round");

// 4. the keeper reveals at the round and resolves when the chip says so
let c: any;
for (;;) { c = await read("getCall", [0n]); if (Number(c.state) >= 1) break; await sleep(1000); }
step(`keeper revealed the call at its round: entry ${c.entry} from the tape`);
for (;;) { c = await read("getCall", [0n]); if (Number(c.state) >= 2) break; await sleep(2000); if (Date.now() - t0 > 240_000) break; }
const states = ["sealed", "revealed", "won", "lost", "expired", "forfeited"];
if (Number(c.state) === 2) { for (let i = 0; i < 60 && Number(c.points) === -2147483648; i++) { await sleep(1000); c = await read("getCall", [0n]); } assert.notEqual(Number(c.points), -2147483648, "win never scored"); }
step(`ruled ${states[Number(c.state)]} by the chip: hi ${c.hi} lo ${c.lo}, points ${c.points}`);
const cal = await read("callers", [caller.address]);
step(`caller record: ${cal[2]} calls, ${cal[3]} wins, ${cal[4]} losses, score ${(Number(cal[5]) / 64).toFixed(2)}R`);

// 5. the keeper's index agrees with the chain
let state: any;
for (let i = 0; i < 20; i++) { state = await (await fetch(`${KEEPER}/api/state`)).json(); if (state.calls[0]?.state === states[Number(c.state)]) break; await sleep(1000); }
assert.equal(state.calls[0].state, states[Number(c.state)]);
assert.equal(state.calls[0].note, body.note);
step(`keeper index matches: ${state.calls.length} call, ${state.snaps.length} snapshots`);
