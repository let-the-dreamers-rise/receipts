// The price tape: reads token prices from X Layer mainnet DEX pools at one block, so anyone can re-read that
// block and get the same numbers. Uniswap v3 style pools give a 60 second TWAP (observe), which a single
// flash trade can't move much; slot0 spot is the fallback for pools with no history. v2 pools use reserves.
import { parseAbi, type Address, type PublicClient } from "viem";

export type Pool = {
  symbol: string;      // what callers see: "OKB", "ETH", "BTC"
  decimals: number;    // tape units: price * 10^decimals must fit in uint32
  pool: Address;
  kind: "v3" | "algebra" | "v2";
  asset: 0 | 1;        // which pool token is the asset (the other is the USD stablecoin)
  dec0: number; dec1: number;
  twap?: number;       // seconds, v3 only (default 60, 0 = spot)
};
const v3 = parseAbi([
  "function slot0() view returns (uint160 sqrtPriceX96, int24 tick, uint16, uint16, uint16, uint8, bool)",
  "function observe(uint32[] secondsAgos) view returns (int56[] tickCumulatives, uint160[] secondsPerLiquidityCumulativeX128s)",
  "function token0() view returns (address)", "function token1() view returns (address)",
]);
const algebra = parseAbi(["function globalState() view returns (uint160 price, int24 tick, uint16, uint16, uint16, uint8, bool)"]);
const v2 = parseAbi(["function getReserves() view returns (uint112, uint112, uint32)"]);
const erc20 = parseAbi(["function decimals() view returns (uint8)", "function symbol() view returns (string)"]);

/** price of the pool's token0 in token1, in whole units */
export const priceFromTick = (tick: number, dec0: number, dec1: number) => Math.pow(1.0001, tick) * Math.pow(10, dec0 - dec1);
export function toUnits(p: Pool, price0in1: number) {
  const usd = p.asset === 0 ? price0in1 : 1 / price0in1;
  const u = Math.round(usd * 10 ** p.decimals);
  if (!(u > 0 && u < 2 ** 32)) throw new Error(`${p.symbol}: ${usd} does not fit the tape at ${p.decimals} decimals`);
  return u;
}
export const fromUnits = (u: number, decimals: number) => u / 10 ** decimals;

export async function readPool(pc: PublicClient, p: Pool, blockNumber: bigint) {
  if (p.kind === "v2") {
    const [r0, r1] = await pc.readContract({ address: p.pool, abi: v2, functionName: "getReserves", blockNumber });
    return { units: toUnits(p, (Number(r1) / 10 ** p.dec1) / (Number(r0) / 10 ** p.dec0)), how: "reserves" };
  }
  if (p.kind === "algebra") {
    const g = await pc.readContract({ address: p.pool, abi: algebra, functionName: "globalState", blockNumber });
    return { units: toUnits(p, priceFromTick(Number(g[1]), p.dec0, p.dec1)), how: "spot" };
  }
  const w = p.twap ?? 60;
  if (w > 0) {
    try {
      const [cum] = await pc.readContract({ address: p.pool, abi: v3, functionName: "observe", args: [[w, 0]], blockNumber });
      const tick = Number(cum[1] - cum[0]) / w;
      return { units: toUnits(p, priceFromTick(tick, p.dec0, p.dec1)), how: `${w}s twap` };
    } catch { /* not enough history: fall through to spot */ }
  }
  const s = await pc.readContract({ address: p.pool, abi: v3, functionName: "slot0", blockNumber });
  return { units: toUnits(p, priceFromTick(Number(s[1]), p.dec0, p.dec1)), how: "spot" };
}
export async function readTape(pc: PublicClient, pools: Pool[], blockNumber?: bigint) {
  const block = blockNumber ?? (await pc.getBlockNumber());
  const rows = await Promise.all(pools.map((p) => readPool(pc, p, block)));
  return { block, prices: rows.map((r) => r.units), how: rows.map((r) => r.how) };
}
/** fill dec0/dec1 and check token order from the chain, for a pools file written by hand */
export async function describePool(pc: PublicClient, pool: Address) {
  const [t0, t1] = await Promise.all([pc.readContract({ address: pool, abi: v3, functionName: "token0" }), pc.readContract({ address: pool, abi: v3, functionName: "token1" })]);
  const info = async (t: Address) => ({ address: t, symbol: await pc.readContract({ address: t, abi: erc20, functionName: "symbol" }), decimals: await pc.readContract({ address: t, abi: erc20, functionName: "decimals" }) });
  return { token0: await info(t0), token1: await info(t1) };
}
