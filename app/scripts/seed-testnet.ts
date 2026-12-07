// Live demo activity on X Layer testnet: demo callers seal short calls on the real (mainnet-priced) tape, two followers
// subscribe in tUSDT so the paid unlock and the 90/10 split show up. The live keeper reveals and rules them.
//   npx tsx scripts/seed-testnet.ts            (reads PRIVATE_KEY from .env as the funder; demo keys go to seed-keys.key, gitignored)
//   ROUNDS=5 GAP=240 npx tsx scripts/seed-testnet.ts
import { createPublicClient, createWalletClient, http, parseEther, formatEther, type Address, type Hex } from "viem";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { receiptsAbi, usdAbi } from "../src/core/abi.ts";
import * as C from "../src/core/call.ts";
import { roundAt, QUICKNET } from "../src/core/drand.ts";

const env = Object.fromEntries(readFileSync(".env", "utf8").split(/\r?\n/).filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const dep = JSON.parse(readFileSync("deploy/1952.json", "utf8"));
const RPC = "https://testrpc.xlayer.tech", R = dep.receipts as Address, USD = dep.usd as Address;
const chain = { id: 1952, name: "X Layer testnet", nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } };
const pc = createPublicClient({ chain, transport: http(RPC, { timeout: 30_000, retryCount: 4 }) });
const funder = privateKeyToAccount(env.PRIVATE_KEY as Hex);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);

const CALLERS = [["@okb_maxi", 25], ["@btc_tape", 15], ["@sol_scalper", 0], ["@eth_range", 40]] as const;
const SKILL = [0.7, 0.6, 0.45, 0.55];
const FAV = [[2, 2, 0, 1], [0, 0, 1, 2], [3, 3, 2, 0], [1, 1, 0, 3]]; // token picks per caller: BTC 0, ETH 1, OKB 2, SOL 3
const NOTES = ["Reclaimed the range high on volume.", "Funding flipped negative, squeeze setup.", "Breakdown retest, fading the bounce.", "Tight base on the 15m, expecting expansion.", "Lower high on the 1h, short the rip.", "Higher low held twice.", "Pool depth thin above, quick wick likely.", "Mean reversion off the session VWAP."];

// demo keys: created once, kept only on this machine (*.key is gitignored)
const KEYFILE = "seed-keys.key";
const keys: { callers: Hex[]; followers: Hex[] } = existsSync(KEYFILE) ? JSON.parse(readFileSync(KEYFILE, "utf8"))
  : { callers: CALLERS.map(() => generatePrivateKey()), followers: [generatePrivateKey(), generatePrivateKey()] };
writeFileSync(KEYFILE, JSON.stringify(keys));
const callers = keys.callers.map((k) => privateKeyToAccount(k)), followers = keys.followers.map((k) => privateKeyToAccount(k));
const wc = (a: ReturnType<typeof privateKeyToAccount>) => createWalletClient({ account: a, chain, transport: http(RPC) });

// one tx at a time per account; gas is estimated after a short pause so the load-balanced RPC has the latest state
async function tx(a: ReturnType<typeof privateKeyToAccount>, what: string, p: any) {
  for (let t = 0; ; t++) {
    try {
      const hash = p.to ? await wc(a).sendTransaction(p) : await wc(a).writeContract(p);
      const r = await pc.waitForTransactionReceipt({ hash });
      if (r.status !== "success") throw new Error(`reverted ${hash}`);
      log(`  ${what}: ${hash}`);
      return hash;
    } catch (e: any) {
      if (t >= 2) throw new Error(`${what}: ${e.shortMessage ?? e.message}`);
      log(`  retry ${what}: ${(e.shortMessage ?? e.message).slice(0, 120)}`); await sleep(6000);
    }
  }
}
const read = (fn: string, args: unknown[] = []) => pc.readContract({ address: R, abi: receiptsAbi, functionName: fn as any, args: args as any }) as Promise<any>;

const MIN_FUNDER = parseEther("0.05"), GAS = parseEther("0.004");
async function fundAll() {
  for (const a of [...callers, ...followers]) {
    if ((await pc.getBalance({ address: a.address })) >= GAS / 2n) continue;
    if ((await pc.getBalance({ address: funder.address })) - GAS < MIN_FUNDER) throw new Error("funder would drop below 0.05 OKB; stopping");
    await tx(funder, `fund ${a.address.slice(0, 8)}`, { to: a.address, value: GAS });
  }
}

async function setup() {
  await fundAll();
  for (let i = 0; i < callers.length; i++) {
    const c = await read("callers", [callers[i].address]);
    if (!c[6]) await tx(callers[i], `join ${CALLERS[i][0]}`, { address: R, abi: receiptsAbi, functionName: "join", args: [CALLERS[i][0], BigInt(CALLERS[i][1] * 1e6)] });
  }
  // followers: a follower key (one signature), test USDT, then a month of the two paid callers
  for (let f = 0; f < followers.length; f++) {
    const a = followers[f];
    const sig = await a.signMessage({ message: C.FOLLOWER_KEY_MESSAGE });
    const pub = C.followerPublic(C.followerSecretFromSignature(sig));
    if ((await read("followerKey", [a.address]).catch(() => "0x")) !== pub) await tx(a, `follower key ${f}`, { address: R, abi: receiptsAbi, functionName: "setFollowerKey", args: [pub] });
    if ((await pc.readContract({ address: USD, abi: usdAbi, functionName: "balanceOf", args: [a.address] })) < 100_000_000n) await tx(a, `tUSDT faucet ${f}`, { address: USD, abi: usdAbi, functionName: "faucet", args: [] });
    await tx(a, `approve ${f}`, { address: USD, abi: usdAbi, functionName: "approve", args: [R, 10n ** 12n] });
    for (const ci of f === 0 ? [0, 1] : [0, 3]) await tx(a, `subscribe ${f} -> ${CALLERS[ci][0]}`, { address: R, abi: receiptsAbi, functionName: "subscribe", args: [callers[ci].address, 1n] });
  }
}

let seed = Number(process.env.SEED ?? 7); const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
async function sealOne(i: number, round: number) {
  const snap = Number(await read("snapCount")) - 1;
  const token = FAV[i][round % 4], entry = Number(await read("priceAt", [BigInt(snap), BigInt(token)]));
  // RISK_MIN/RISK_SPAN/RR_MIN/RR_SPAN tune how far targets and stops sit (fractions of the entry price)
  const long = rnd() > 0.45, risk = Number(process.env.RISK_MIN ?? 0.003) + rnd() * Number(process.env.RISK_SPAN ?? 0.004), rr = Number(process.env.RR_MIN ?? 0.8) + rnd() * Number(process.env.RR_SPAN ?? 1.4);
  const reward = risk * rr * (rnd() < SKILL[i] ? 0.8 : 1.25);
  const target = Math.round(entry * (long ? 1 + reward : 1 - reward)), stop = Math.round(entry * (long ? 1 - risk : 1 + risk));
  const horizon = process.env.HORIZON ? Number(process.env.HORIZON) : [900, 1800, 3600][Math.floor(rnd() * 3)], delay = Number(process.env.DELAY_MIN ?? 300) + Math.floor(rnd() * Number(process.env.DELAY_SPAN ?? 900));
  const body = C.newBody({ token, long, target, stop, horizon, note: NOTES[Math.floor(rnd() * NOTES.length)] });
  const rr2 = roundAt(Math.floor(Date.now() / 1000) + delay, QUICKNET);
  const { sealed, K } = await C.sealBody(body, rr2, QUICKNET);
  // paid unlock: wrap the key to this caller's subscribers' follower keys
  const subs: { addr: Address; key: Hex }[] = [];
  for (const [f, a] of followers.entries()) if ((f === 0 ? [0, 1] : [0, 3]).includes(i)) subs.push({ addr: a.address, key: await read("followerKey", [a.address]) });
  const wraps = subs.length ? await C.wrapKey(K, subs) : "0x";
  const sym = ["BTC", "ETH", "OKB", "SOL"][token];
  return tx(callers[i], `${CALLERS[i][0]} ${long ? "LONG" : "SHORT"} ${sym} entry ${entry} tgt ${target} stop ${stop} lock ${Math.round(delay / 60)}m win ${horizon / 60}m`,
    { address: R, abi: receiptsAbi, functionName: "sealCall", args: [C.commitmentOf(callers[i].address, body), BigInt(rr2), sealed, wraps] });
}

log(`funder ${funder.address}: ${formatEther(await pc.getBalance({ address: funder.address }))} OKB`);
if (!process.env.SKIP_SETUP) await setup();
const ROUNDS = Number(process.env.ROUNDS ?? 5), GAP = Number(process.env.GAP ?? 240);
for (let round = 0; round < ROUNDS; round++) {
  await fundAll();
  const only = process.env.ONLY ? process.env.ONLY.split(",").map(Number) : callers.map((_, i) => i); // e.g. ONLY=1,2,3 leaves @okb_maxi free
  for (const i of only) await sealOne(i, round).catch((e) => log("seal failed", e.message.slice(0, 200)));
  log(`round ${round + 1}/${ROUNDS} sealed; calls on chain: ${await read("callCount")}; funder ${formatEther(await pc.getBalance({ address: funder.address }))} OKB`);
  if (round < ROUNDS - 1) await sleep(GAP * 1000);
}
log("seeded; the keeper reveals and rules them as their rounds come due");
