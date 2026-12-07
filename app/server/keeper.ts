// Receipts keeper. One small Node process, no framework. Anyone can run one: nothing it does needs a secret
// beyond a gas key, and every step is checked by the contract.
//   price tape   every SNAP_EVERY s: read prices from X Layer mainnet pools at one block, post them with that block
//   reveal       when a call's drand round is signed: open the time-lock, check the commitment, reveal on chain
//   forfeit      a call nobody can open (bad ciphertext) counts as a loss after the grace period
//   resolve      after each snapshot, ask the chip for a ruling on every open call (eth_call first, send if it changes)
//   index        GET /api/state: every call, caller and snapshot, read from events, with the block to check each one
//   drip         POST /drip (testnet only): a little test OKB + 1,000 tUSDT for a new in-browser wallet
//
// env: RPC, CHAIN_ID, RECEIPTS, KEEPER_KEY, PORT=8787, DATA=./keeper-data, DRAND_API, DRAND_INFO (JSON),
//      PRICES=mainnet|sim, PRICE_RPC=https://rpc.xlayer.tech, POOLS=deploy/pools.xlayer.json, SNAP_EVERY=60,
//      START_BLOCK, LOG_SPAN=100, ORIGINS=*
import { tgInit, tgInfo, tgLink, tgLinkOf, tgNotify, tgPoll, tgEnabled } from "./telegram.ts";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { createPublicClient, createWalletClient, http, parseEther, decodeEventLog, isAddress, type Hex, type Address, type Log } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { receiptsAbi, usdAbi } from "../src/core/abi.ts";
import { QUICKNET, roundTime, verifyBeacon, type DrandInfo } from "../src/core/drand.ts";
import { openWithBeacon, commitmentOf, saltOf } from "../src/core/call.ts";
import { readTape, type Pool } from "../src/core/prices.ts";

const env = process.env;
const RPC = env.RPC ?? "http://127.0.0.1:8545";
const RECEIPTS = env.RECEIPTS as Address;
const DATA = env.DATA ?? "./keeper-data";
const DRAND_API = env.DRAND_API ?? "https://api.drand.sh";
const INFO: DrandInfo = env.DRAND_INFO ? JSON.parse(env.DRAND_INFO) : QUICKNET;
const ORIGINS = (env.ORIGINS ?? "*").split(",");
const SNAP_EVERY = Number(env.SNAP_EVERY ?? 60);
const LOG_SPAN = BigInt(env.LOG_SPAN ?? 100);
const GRACE = 3600;
mkdirSync(DATA, { recursive: true });
const acct = privateKeyToAccount(env.KEEPER_KEY as Hex);
const chain = { id: Number(env.CHAIN_ID ?? 1952), name: "x", nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } };
const pc = createPublicClient({ chain, transport: http(RPC, { timeout: 20_000 }) });
const wc = createWalletClient({ account: acct, chain, transport: http(RPC) });
const TESTNET = chain.id !== 196;
const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);
const read = (functionName: string, args: unknown[] = []) => pc.readContract({ address: RECEIPTS, abi: receiptsAbi, functionName: functionName as any, args: args as any }) as Promise<any>;

// one tx at a time from one key
let queue: Promise<unknown> = Promise.resolve();
function send(fn: string, args: unknown[], to: Address = RECEIPTS, abi: any = receiptsAbi) {
  const p = queue.then(async () => {
    const hash = await wc.writeContract({ address: to, abi, functionName: fn as any, args: args as any } as any);
    const r = await pc.waitForTransactionReceipt({ hash });
    if (r.status !== "success") throw new Error(`${fn} reverted (${hash})`);
    return { hash, r };
  });
  queue = p.catch(() => {});
  return p;
}
const sendValue = (to: Address, value: bigint) => {
  const p = queue.then(async () => { const hash = await wc.sendTransaction({ to, value } as any); await pc.waitForTransactionReceipt({ hash }); return hash; });
  queue = p.catch(() => {});
  return p;
};

// ---------- index (events -> state the app can show; each item carries its block so the app can re-check it) ----------
type CallRow = {
  id: number; caller: Address; commitment: Hex; revealRound: number; snap: number; sealedAt: number; block: string; tx: Hex;
  sealedCall: Hex; keyWraps: Hex; state: string; token?: number; long?: boolean; entry?: number; target?: number; stop?: number; horizon?: number;
  hi?: number; lo?: number; points?: number; note?: string; revealTx?: Hex; resolveTx?: Hex; scoreTx?: Hex; resolvedAt?: number; opened?: "beacon" | "fail";
};
type State = {
  from: string; tokens: { symbol: string; decimals: number }[]; callers: Record<string, { handle: string; price30d: string; joined: string }>;
  calls: CallRow[]; snaps: { s: number; at: number; source: string; prices: number[] }[]; subs: { caller: Address; follower: Address; until: number; paid: string; tx: Hex }[];
  keys: Record<string, Hex>;
};
const SF = `${DATA}/state-${chain.id}-${RECEIPTS?.toLowerCase()}.json`;
const st: State = existsSync(SF) ? JSON.parse(readFileSync(SF, "utf8")) : { from: env.START_BLOCK ?? "0", tokens: [], callers: {}, calls: [], snaps: [], subs: [], keys: {} };
const saveState = () => writeFileSync(SF, JSON.stringify(st));
const STATES = ["sealed", "revealed", "won", "lost", "expired", "forfeited"];

function apply(l: Log, ts: number) {
  let ev: any;
  try { ev = decodeEventLog({ abi: receiptsAbi, data: l.data, topics: l.topics }); } catch { return; }
  const a = ev.args;
  switch (ev.eventName) {
    case "TokenListed": st.tokens[Number(a.token)] = { symbol: a.symbol, decimals: a.decimals }; break;
    case "Snapshot": st.snaps.push({ s: Number(a.snap), at: Number(a.at), source: String(a.sourceBlock), prices: a.prices.map(Number) }); if (st.snaps.length > 20_000) st.snaps.splice(0, st.snaps.length - 20_000); break;
    case "CallerJoined": st.callers[a.caller.toLowerCase()] = { handle: a.handle, price30d: String(a.price30d), joined: String(l.blockNumber) }; break;
    case "FollowerKey": st.keys[a.follower.toLowerCase()] = a.key; break;
    case "Subscribed": st.subs.push({ caller: a.caller, follower: a.follower, until: Number(a.until), paid: String(a.paid), tx: l.transactionHash! }); break;
    case "CallSealed": st.calls[Number(a.id)] = { id: Number(a.id), caller: a.caller, commitment: a.commitment, revealRound: Number(a.revealRound), snap: Number(a.snap), sealedAt: ts, block: String(l.blockNumber), tx: l.transactionHash!, sealedCall: a.sealedCall, keyWraps: a.keyWraps, state: "sealed" }; break;
    case "CallRevealed": Object.assign(st.calls[Number(a.id)], { state: "revealed", token: a.token, long: a.long, entry: a.entry, target: a.target, stop: a.stop, horizon: a.horizon, revealTx: l.transactionHash }); break;
    case "CallResolved": Object.assign(st.calls[Number(a.id)], { state: STATES[a.outcome], hi: a.hi, lo: a.lo, resolveTx: l.transactionHash, resolvedAt: ts }); break;
    case "CallScored": Object.assign(st.calls[Number(a.id)], { points: Number(a.points), scoreTx: l.transactionHash }); break;
  }
}
async function index() {
  const head = await pc.getBlockNumber();
  let from = BigInt(st.from);
  let n = 0;
  while (from <= head && n++ < 50) {
    const to = from + LOG_SPAN - 1n < head ? from + LOG_SPAN - 1n : head;
    const logs = await pc.getLogs({ address: RECEIPTS, fromBlock: from, toBlock: to });
    const times = new Map<bigint, number>();
    for (const l of logs) {
      if (!times.has(l.blockNumber!)) times.set(l.blockNumber!, Number((await pc.getBlock({ blockNumber: l.blockNumber! })).timestamp));
      apply(l, times.get(l.blockNumber!)!);
    }
    from = to + 1n; st.from = String(from);
  }
  saveState();
}

// ---------- drand ----------
async function beacon(round: number): Promise<string | null> {
  if (Date.now() / 1000 < roundTime(round, INFO)) return null;
  try { const r = await fetch(`${DRAND_API}/${INFO.hash}/public/${round}`); if (!r.ok) return null; const s = (await r.json()).signature; return verifyBeacon(round, s, INFO) ? s : null; }
  catch { return null; }
}

// ---------- price tape ----------
const POOLS: Pool[] = existsSync(env.POOLS ?? "deploy/pools.xlayer.json") ? JSON.parse(readFileSync(env.POOLS ?? "deploy/pools.xlayer.json", "utf8")) : [];
const priceClient = createPublicClient({ transport: http(env.PRICE_RPC ?? "https://rpc.xlayer.tech", { timeout: 15_000 }) });
const sim: number[] = [];
async function snapshot() {
  // trustless mode: the contract reads the pools itself; the keeper only pays gas to trigger it
  if ((await read("tape")) !== "0x0000000000000000000000000000000000000000") {
    const { hash } = await send("pullSnapshot", []);
    return log(`snapshot (contract read the pools) ${hash.slice(0, 10)}`);
  }
  const n = Number(await read("tokenCount"));
  if (n === 0) return;
  if ((env.PRICES ?? "mainnet") === "sim") {
    // local demo only: a random walk, posted with source block 0 so nobody mistakes it for market data
    const start = JSON.parse(env.SIM_START ?? "[]");
    for (let i = 0; i < n; i++) { const p = sim[i] ?? start[i] ?? 10_000; sim[i] = Math.max(1, Math.round(p * (1 + (Math.random() - 0.5) * Number(env.SIM_VOL ?? 0.01)))); }
    const { hash } = await send("postSnapshot", [0n, sim.slice(0, n)]);
    return log(`snapshot (sim) ${sim.slice(0, n).join(" ")} ${hash.slice(0, 10)}`);
  }
  if (POOLS.length !== n) throw new Error(`pools file has ${POOLS.length} tokens, contract lists ${n}`);
  const t = await readTape(priceClient as any, POOLS);
  const { hash } = await send("postSnapshot", [t.block, t.prices]);
  log(`snapshot @${t.block} ${POOLS.map((p, i) => `${p.symbol} ${t.prices[i]}`).join(" ")} ${hash.slice(0, 10)}`);
}

// ---------- calls ----------
async function work() {
  const now = Date.now() / 1000;
  for (const row0 of st.calls) {
    if (!row0 || (row0.state !== "sealed" && row0.state !== "revealed" && !(row0.state === "won" && row0.points === undefined))) continue;
    const id = row0.id;
    const c = await read("getCall", [BigInt(id)]);
    const s = Number(c.state);
    if (s === 0) { // sealed
      if (now < roundTime(Number(c.revealRound), INFO)) continue;
      const row = st.calls[id];
      if (!row) continue; // not indexed yet
      try {
        const { body } = await openWithBeacon(row.sealedCall, beacon, INFO);
        if (commitmentOf(c.caller, body) !== c.commitment) throw new Error("opened call does not match its commitment");
        const { hash } = await send("reveal", [BigInt(id), body.token, body.long, body.target, body.stop, body.horizon, saltOf(body)]);
        row.note = body.note; row.opened = "beacon"; saveState();
        log(`call ${id}: revealed at round ${c.revealRound} ${hash.slice(0, 10)}`);
      } catch (e: any) {
        row.opened = "fail"; saveState();
        if (now > roundTime(Number(c.revealRound), INFO) + GRACE + 5) {
          try { const { hash } = await send("forfeit", [BigInt(id)]); log(`call ${id}: forfeited ${hash.slice(0, 10)}`); } catch (x: any) { log(`call ${id}: forfeit`, x.shortMessage ?? x.message); }
        } else log(`call ${id}: cannot open yet: ${e.message}`);
      }
    } else if (s === 1) { // revealed: simulate first, send only if the ruling or scan position changes something worth a tx
      try {
        const { result } = await pc.simulateContract({ account: acct, address: RECEIPTS, abi: receiptsAbi, functionName: "resolve", args: [BigInt(id)] });
        const lag = Number(await read("snapCount")) - Number(c.scanned);
        if (Number(result) !== 1 || lag > 300) { const { hash } = await send("resolve", [BigInt(id)]); log(`call ${id}: ${STATES[Number(result)]} ${hash.slice(0, 10)}`); }
      } catch (e: any) { log(`call ${id}: resolve`, e.shortMessage ?? e.message); }
    } else if (s === 2) { // won: gas estimation takes resolve()'s cheap path, so the score chip usually runs in its own tx
      if (Number(c.points) !== UNSCORED) { row0.points = Number(c.points); saveState(); continue; }
      try { const { hash } = await send("score", [BigInt(id)]); log(`call ${id}: scored ${hash.slice(0, 10)}`); }
      catch (e: any) { log(`call ${id}: score`, e.shortMessage ?? e.message); }
    }
  }
}
const UNSCORED = -2147483648;

// ---------- HTTP ----------
function cors(req: IncomingMessage, res: ServerResponse) {
  const o = req.headers.origin ?? "*";
  res.setHeader("access-control-allow-origin", ORIGINS.includes("*") || ORIGINS.includes(o) ? o : ORIGINS[0]);
  res.setHeader("access-control-allow-methods", "GET,POST,OPTIONS");
  res.setHeader("access-control-allow-headers", "content-type");
}
const json = (res: ServerResponse, code: number, v: unknown) => { res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(v, (_, x) => (typeof x === "bigint" ? String(x) : x))); };
const body = (req: IncomingMessage) => new Promise<any>((ok, bad) => { let s = ""; req.on("data", (c) => { s += c; if (s.length > 10_000) bad(new Error("too big")); }); req.on("end", () => { try { ok(JSON.parse(s || "{}")); } catch (e) { bad(e); } }); });
const dripped = new Map<string, number>();
async function drip(addr: string) {
  if (!TESTNET) return [403, { error: "testnet only" }] as const;
  if (!isAddress(addr)) return [400, { error: "bad address" }] as const;
  const k = addr.toLowerCase(), last = dripped.get(k) ?? 0;
  if (Date.now() - last < 6 * 3600_000) return [429, { error: "Already topped up. Try again later." }] as const;
  dripped.set(k, Date.now());
  const out: any = {};
  if ((await pc.getBalance({ address: addr as Address })) < parseEther("0.001")) out.gas = await sendValue(addr as Address, parseEther("0.003"));
  try { const usd = await read("usd"); const { hash } = await send("faucetTo", [addr], usd, usdAbi); out.usd = hash; } catch (e: any) { out.usdError = e.shortMessage ?? e.message; }
  log(`drip ${addr.slice(0, 10)}`);
  return [200, out] as const;
}
let lastSnapAt = 0, healthy = { snap: "", index: "", work: "" };
createServer(async (req, res) => {
  cors(req, res);
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  try {
    if (req.method === "GET" && req.url?.startsWith("/api/state")) return json(res, 200, { chainId: chain.id, receipts: RECEIPTS, keeper: acct.address, lastSnapAt, ...st });
    if (req.method === "GET" && req.url === "/health") return json(res, 200, { ok: true, keeper: acct.address, testnet: TESTNET, prices: env.PRICES ?? "mainnet", balance: String(await pc.getBalance({ address: acct.address })), ...healthy });
    if (req.method === "GET" && req.url === "/tg") return json(res, 200, tgInfo());
    if (req.method === "GET" && req.url?.startsWith("/tg/link?")) { const a = new URL(req.url, "http://x").searchParams.get("address") ?? ""; return json(res, 200, { link: tgLinkOf(a) }); }
    if (req.method === "POST" && req.url === "/tg/link") { const [c, v] = await tgLink(await body(req), async (a) => st.callers[a.toLowerCase()]?.handle ?? (await read("callers", [a]).then((c: any) => (c[6] ? c[0] : undefined)).catch(() => undefined))); return json(res, c, v); }
    if (req.method === "POST" && req.url === "/drip") { const [c, v] = await drip((await body(req)).address); return json(res, c, v); }
    json(res, 404, { error: "not found" });
  } catch (e: any) { log("http", e.shortMessage ?? e.message); json(res, 500, { error: "keeper error" }); }
}).listen(Number(env.PORT ?? 8787), () => log(`keeper ${acct.address} for ${RECEIPTS} on chain ${chain.id}, prices: ${env.PRICES ?? "mainnet"}`));

const loop = (name: keyof typeof healthy, fn: () => Promise<unknown>, ms: number) => (async function go() {
  try { await fn(); healthy[name] = new Date().toISOString(); } catch (e: any) { log(name, e.shortMessage ?? e.message); }
  setTimeout(go, ms);
})();
loop("index", async () => { await index(); await tgNotify(st, INFO); }, 2000);
tgInit(DATA, `${chain.id}-${RECEIPTS?.toLowerCase()}`);
if (tgEnabled) setInterval(() => tgPoll(st).catch((e) => log("tg poll", e.message)), 4000);
loop("snap", async () => { if (Date.now() / 1000 - lastSnapAt >= SNAP_EVERY) { lastSnapAt = Date.now() / 1000; await snapshot(); } }, 1000);
loop("work", work, 3000);
