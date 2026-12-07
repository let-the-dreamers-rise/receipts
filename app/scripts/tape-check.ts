// Trustless-tape check against X Layer mainnet with nothing deployed and nothing spent: runs PoolTape's read()
// as a deployless eth_call (the contract's creation code goes in the call), on the real pools at the latest block,
// and compares it with the keeper's off-chain math (src/core/prices.ts) on the same block.
//   RPC=https://rpc.xlayer.tech npx tsx scripts/tape-check.ts [pools file]
import { createPublicClient, http, encodeDeployData, type Address } from "viem";
import { readFileSync, writeFileSync } from "node:fs";
import { readTape, type Pool } from "../src/core/prices.ts";

const RPC = process.env.RPC ?? "https://rpc.xlayer.tech";
const pools: Pool[] = JSON.parse(readFileSync(process.argv[2] ?? new URL("../deploy/pools.xlayer.json", import.meta.url), "utf8"));
const art = JSON.parse(readFileSync(new URL("../deploy/artifacts.json", import.meta.url), "utf8"));
const pc = createPublicClient({ transport: http(RPC, { timeout: 60_000, retryCount: 4 }) });
const block = await pc.getBlockNumber();
const feeds = pools.map((p) => ({ pool: p.pool as Address, assetIs0: p.asset === 0, dec0: p.dec0, dec1: p.dec1, decimals: p.decimals, window: p.twap ?? 60 }));
const code = encodeDeployData({ abi: art.PoolTape.abi, bytecode: art.PoolTape.bytecode, args: [feeds] });
const onchain = (await pc.readContract({ abi: art.PoolTape.abi, code, functionName: "read", blockNumber: block } as any)) as number[];
const off = await readTape(pc as any, pools, block);
const rows = pools.map((p, i) => ({ symbol: p.symbol, contract: Number(onchain[i]) / 10 ** p.decimals, keeper: off.prices[i] / 10 ** p.decimals, deviation: Math.abs(Number(onchain[i]) - off.prices[i]) / off.prices[i] }));
console.table(rows);
const worst = Math.max(...rows.map((r) => r.deviation));
const out = { what: "PoolTape.read() on X Layer mainnet pools (deployless eth_call) vs the keeper's math", chainId: await pc.getChainId(), block: String(block), at: new Date().toISOString(), rows, worst, result: worst <= 0.0005 ? "pass" : "fail" };
writeFileSync(new URL("../deploy/tape-check.json", import.meta.url), JSON.stringify(out, null, 1));
console.log(`${out.result}: worst deviation ${(worst * 100).toFixed(4)}% at block ${block} -> deploy/tape-check.json`);
if (out.result !== "pass") process.exit(1);
