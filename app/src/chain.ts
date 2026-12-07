// Everything the app reads. The chain is the source of truth; the keeper's index is only a faster way to get
// the price history. Every call, record and ruling on screen is read from X Layer directly.
import { createPublicClient, http, fallback, hexToBytes, bytesToHex, type Hex, type Address } from "viem";
import { receiptsAbi, circuitsAbi } from "./core/abi";
import { Net as Netlist, Registry } from "./core/chip";
import type { Net } from "./config";

export const STATES = ["sealed", "revealed", "won", "lost", "expired", "forfeited"] as const;
export type CallState = (typeof STATES)[number];
export type Token = { symbol: string; decimals: number };
export type Call = {
  id: number; caller: Address; sealedAt: number; snapAtSeal: number; revealRound: number; commitment: Hex; state: CallState;
  token: number; long: boolean; target: number; stop: number; entry: number; horizon: number; hi: number; lo: number;
  scanned: number; resolvedAt: number; sealBlock: bigint; points: number;
};
export type Caller = { address: Address; handle: string; price30d: bigint; calls: number; wins: number; losses: number; score: number };
export type Snap = { s: number; at: number; source: string; prices: number[] };

const num = (x: any) => Number(x);
export function chain(net: Net) {
  const pc = createPublicClient({ batch: { multicall: false }, transport: fallback(net.rpcs.map((u) => http(u, { timeout: 15_000, batch: { batchSize: 10, wait: 10 } }))) });
  const read = (functionName: string, args: unknown[] = []) => pc.readContract({ address: net.receipts, abi: receiptsAbi, functionName: functionName as any, args: args as any }) as Promise<any>;
  const toCall = (id: number, c: any): Call => ({
    id, caller: c.caller, sealedAt: num(c.sealedAt), snapAtSeal: num(c.snapAtSeal), revealRound: num(c.revealRound), commitment: c.commitment,
    state: STATES[num(c.state)], token: num(c.token), long: c.long, target: num(c.target), stop: num(c.stop), entry: num(c.entry), horizon: num(c.horizon),
    hi: num(c.hi), lo: num(c.lo), scanned: num(c.scanned), resolvedAt: num(c.resolvedAt), sealBlock: BigInt(c.sealBlock), points: num(c.points),
  });
  const api = {
    pc, read,
    async tokens(): Promise<Token[]> {
      const n = num(await read("tokenCount"));
      return Promise.all(Array.from({ length: n }, async (_, i) => { const t = await read("tokens", [BigInt(i)]); return { symbol: t[0], decimals: num(t[1]) }; }));
    },
    async caller(a: Address): Promise<Caller | null> {
      const c = await read("callers", [a]);
      if (!c[6]) return null;
      return { address: a, handle: c[0], price30d: c[1], calls: num(c[2]), wins: num(c[3]), losses: num(c[4]), score: num(c[5]) };
    },
    async callers(): Promise<Caller[]> {
      const n = num(await read("callerCount"));
      const addrs: Address[] = await Promise.all(Array.from({ length: n }, (_, i) => read("callerList", [BigInt(i)])));
      return (await Promise.all(addrs.map((a) => api.caller(a)))).filter(Boolean) as Caller[];
    },
    async callCount() { return num(await read("callCount")); },
    async call(id: number) { return toCall(id, await read("getCall", [BigInt(id)])); },
    async calls(from = 0): Promise<Call[]> {
      const n = await api.callCount();
      return Promise.all(Array.from({ length: Math.max(0, n - from) }, (_, i) => api.call(from + i)));
    },
    /** the sealed call and the key wraps, from the CallSealed event in the block it was sealed in */
    async sealedBlob(c: Call) {
      const logs = await pc.getContractEvents({ address: net.receipts, abi: receiptsAbi, eventName: "CallSealed", args: { id: BigInt(c.id) } as any, fromBlock: c.sealBlock, toBlock: c.sealBlock });
      const a = (logs[0] as any)?.args;
      if (!a) throw new Error("sealed call not found in its block");
      return { sealedCall: a.sealedCall as Hex, keyWraps: a.keyWraps as Hex, tx: logs[0].transactionHash as Hex };
    },
    async snapCount() { return num(await read("snapCount")); },
    async snap(s: number, nTokens: number): Promise<Snap> {
      const [at, source, prices] = await Promise.all([read("snapTime", [BigInt(s)]), read("snapSource", [BigInt(s)]), Promise.all(Array.from({ length: nTokens }, (_, i) => read("priceAt", [BigInt(s), BigInt(i)])))]);
      return { s, at: num(at), source: String(source), prices: prices.map(num) };
    },
    async followerKey(a: Address): Promise<Hex | null> { const k = await read("followerKey", [a]); return k && k !== "0x" ? k : null; },
    /** followers who subscribed in the last few thousand blocks, read straight from chain so a keeper that is behind can't drop them */
    async recentSubscribers(caller: Address): Promise<Address[]> {
      try {
        const head = await pc.getBlockNumber();
        const logs = await pc.getContractEvents({ address: net.receipts, abi: receiptsAbi, eventName: "Subscribed", args: { caller } as any, fromBlock: head > 5000n ? head - 5000n : 0n, toBlock: "latest" });
        return logs.map((l: any) => l.args.follower as Address);
      } catch { return []; }
    },
    async subscribedUntil(caller: Address, follower: Address) { return num(await read("subscribedUntil", [caller, follower])); },
    async rule(long: boolean, hi: number, lo: number, target: number, stop: number) { const [win, loss] = await read("rule", [long, hi, lo, target, stop]); return { win, loss }; },
    async chipEval(input: Uint8Array, id: bigint = BigInt(net.chipId)) { return hexToBytes(await pc.readContract({ address: net.processor, abi: circuitsAbi, functionName: "eval", args: [id, bytesToHex(input)] }) as Hex); },
    async circuitInfo(cpu: Hex, cid: bigint) {
      const [nIn, nOut, nState, gates] = await pc.readContract({ address: cpu, abi: circuitsAbi, functionName: "circuitInfo", args: [cid] }) as any;
      return { nIn: num(nIn), nOut: num(nOut), nState: num(nState), gates: num(gates) };
    },
    /** fetch a circuit and everything it REFs from chain into a registry the browser can run */
    async loadCircuit(cpu: Hex, cid: bigint, R = new Registry(), seen = new Set<string>()) {
      const k = R.key(cpu, cid);
      if (seen.has(k)) return R;
      seen.add(k);
      const info = await api.circuitInfo(cpu, cid);
      const bytes = hexToBytes(await pc.readContract({ address: cpu, abi: circuitsAbi, functionName: "netlist", args: [cid] }) as Hex);
      const n = Netlist.decode(bytes, info.nIn);
      R.add(cpu, cid, n, info.nOut);
      for (const e of n.els) if (e.t === "R") await api.loadCircuit(e.cpu as Hex, e.id, R, seen);
      return R;
    },
    /** the keeper's index: price history and notes. Optional: pages work without it, with less history. */
    async keeperState(): Promise<{ snaps: Snap[]; calls: any[]; lastSnapAt: number } | null> {
      if (!net.keeper) return null;
      try { const r = await fetch(`${net.keeper}/api/state`, { cache: "no-store" }); return r.ok ? await r.json() : null; } catch { return null; }
    },
  };
  return api;
}
export type Chain = ReturnType<typeof chain>;
