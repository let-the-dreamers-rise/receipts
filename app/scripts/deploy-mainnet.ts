// Receipts on X Layer MAINNET, on the real TapeOut contracts, in trustless price mode. This spends real OKB
// (about 0.015 OKB in fees plus gas), so it refuses to run without --i-approve-spend and stops if the total
// would pass MAX_OKB. Rehearse it for free first on a fork:
//   anvil --fork-url https://rpc.xlayer.tech --chain-id 196 --port 8546 &
//   RPC=http://127.0.0.1:8546 PRIVATE_KEY=<anvil #0> npx tsx scripts/deploy-mainnet.ts --i-approve-spend
// For real:  RPC=https://rpc.xlayer.tech PRIVATE_KEY=0x… npx tsx scripts/deploy-mainnet.ts --i-approve-spend
// Steps: create the "Receipts" processor with the TapeOut factory, mint the NAND it burns, tape out the five
// circuits, check both chips with eval() against the reference, deploy PoolTape (real pools) and Receipts with
// the pools' USD stablecoin, list the tokens, lock prices to the pools, take the first snapshot.
import { createPublicClient, createWalletClient, http, parseAbi, parseEther, formatEther, bytesToHex, hexToBytes, decodeEventLog, type Hex, type Address } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { readFileSync, writeFileSync } from "node:fs";
import { cellGE, cellCall, callInput, referenceOutcome, cellSubMux, cellScore, scoreInput, referencePoints, PW, SW, QB } from "../src/core/scorer.ts";
import { pack } from "../src/core/chip.ts";
import type { Pool } from "../src/core/prices.ts";

if (!process.argv.includes("--i-approve-spend")) { console.log("refusing: this spends real OKB. Re-run with --i-approve-spend once Ash has said yes."); process.exit(1); }
const RPC = process.env.RPC ?? "https://rpc.xlayer.tech";
const MAX_OKB = parseEther(process.env.MAX_OKB ?? "0.03");
const FACTORY = "0x1f09daefa827f02cbb40967cc91b259763760761" as Address;
const chain = { id: 196, name: "X Layer", nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } };
const pc = createPublicClient({ chain, transport: http(RPC, { timeout: 60_000, retryCount: 4 }) });
if ((await pc.getChainId()) !== 196) throw new Error("not X Layer mainnet (or a fork of it)");
const acct = privateKeyToAccount(process.env.PRIVATE_KEY as Hex);
const wc = createWalletClient({ account: acct, chain, transport: http(RPC) });
const art = JSON.parse(readFileSync(new URL("../deploy/artifacts.json", import.meta.url), "utf8"));
const pools: Pool[] = JSON.parse(readFileSync(new URL("../deploy/pools.xlayer.json", import.meta.url), "utf8"));
const factoryAbi = parseAbi(["function deployFee() view returns (uint256)", "function createCPU(string,string,string,uint256,uint256) payable returns (address,address)", "event CPUCreated(address indexed circuits, address indexed transistors, address indexed creator, string name, uint256 supply, uint256 mintPrice)"]);
const trAbi = parseAbi(["function mint(uint256 id, uint256 amount) payable", "function protocolFee() view returns (uint256)"]);
const cAbi = parseAbi(["function tapeout(bytes nl, uint32 nIn, uint32 nOut) payable returns (uint256)", "function TAPEOUT_FEE() view returns (uint256)", "function eval(uint256 id, bytes inputs) view returns (bytes)", "event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)"]);
const poolAbi = parseAbi(["function token0() view returns (address)", "function token1() view returns (address)"]);

const start = await pc.getBalance({ address: acct.address });
console.log(`deployer ${acct.address}: ${formatEther(start)} OKB, spend cap ${formatEther(MAX_OKB)} OKB`);
const out: any = { chainId: 196, deployer: acct.address, at: new Date().toISOString(), factory: FACTORY, txs: [] };
const file = new URL(`../deploy/196${RPC.includes("127.0.0.1") ? ".fork" : ""}.json`, import.meta.url), save = () => writeFileSync(file, JSON.stringify(out, null, 1));
const spent = async () => start - (await pc.getBalance({ address: acct.address }));
const wait = async (what: string, hash: Hex) => {
  const r = await pc.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error(`${what} reverted ${hash}`);
  out.txs.push({ what, hash, gas: String(r.gasUsed) }); save();
  const s = await spent(); console.log(`  ${what}: ${hash} (${r.gasUsed} gas, ${formatEther(s)} OKB so far)`);
  if (s > MAX_OKB) throw new Error(`stopped: spent ${formatEther(s)} OKB, over the cap`);
  return r;
};

// fees up front, so we stop before spending anything if the total is over the cap
const deployFee = await pc.readContract({ address: FACTORY, abi: factoryAbi, functionName: "deployFee" });
console.log(`  createCPU fee ${formatEther(deployFee)} OKB`);
if (deployFee > MAX_OKB / 2n) throw new Error("factory fee is higher than expected; not spending");

const r1 = await wait("createCPU Receipts", await wc.writeContract({ address: FACTORY, abi: factoryAbi, functionName: "createCPU", args: ["Receipts", "RCPT", "Rules crypto calls: win, loss or open, and scores them in R.", 10000n, 0n], value: deployFee }));
const ev = r1.logs.map((l) => { try { return decodeEventLog({ abi: factoryAbi, ...l }); } catch { return null; } }).find((x) => x?.eventName === "CPUCreated") as any;
const CPU = ev.args.circuits as Address, TR = ev.args.transistors as Address;
Object.assign(out, { processor: CPU, transistors: TR }); save();
const ge = cellGE(), own = (n: { els: { t: string }[] }) => n.els.filter((e) => e.t === "N").length;
const nand = ge.els.length + own(cellCall(CPU, { ge: 0n })) + cellSubMux(PW).els.length + cellSubMux(SW).els.length + own(cellScore(CPU, { ge: 0n, sub32: 0n, sub33: 0n }));
const pfee = await pc.readContract({ address: TR, abi: trAbi, functionName: "protocolFee" });
await wait(`mint ${nand} NAND`, await wc.writeContract({ address: TR, abi: trAbi, functionName: "mint", args: [0n, BigInt(nand)], value: pfee }));
const fee = await pc.readContract({ address: CPU, abi: cAbi, functionName: "TAPEOUT_FEE" });
const tape = async (what: string, nl: Uint8Array, nIn: number, nOut: number) => {
  const r = await wait(`tapeout ${what}`, await wc.writeContract({ address: CPU, abi: cAbi, functionName: "tapeout", args: [bytesToHex(nl), nIn, nOut], value: fee }));
  const t = r.logs.map((l) => { try { return decodeEventLog({ abi: cAbi, ...l }); } catch { return null; } }).find((x: any) => x?.eventName === "Transfer" && x.args.from === "0x0000000000000000000000000000000000000000") as any;
  return t.args.tokenId as bigint;
};
const geId = await tape("ge32 cell", ge.encode(), 64, 1);
const chipId = await tape("call ruling chip", cellCall(CPU, { ge: geId }).encode(), 130, 2);
const sub32 = await tape("sub32 cell", cellSubMux(PW).encode(), 2 * PW, PW + 1);
const sub33 = await tape("sub33 cell", cellSubMux(SW).encode(), 2 * SW, SW + 1);
const scoreChipId = await tape("score chip (divider)", cellScore(CPU, { ge: geId, sub32, sub33 }).encode(), 97, QB);
Object.assign(out, { cells: { ge: String(geId), sub32: String(sub32), sub33: String(sub33) }, chipId: String(chipId), scoreChipId: String(scoreChipId) }); save();

// both chips must agree with the reference before anything depends on them (eval is a free view call)
let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed; };
for (let i = 0; i < 40; i++) {
  const a = BigInt(1 + (rnd() % 100000)), b = BigInt(1 + (rnd() % 100000));
  const c = { valid: true, long: rnd() % 2 === 0, max: a > b ? a : b, min: a > b ? b : a, target: BigInt(1 + (rnd() % 100000)), stop: BigInt(1 + (rnd() % 100000)) };
  const o = hexToBytes(await pc.readContract({ address: CPU, abi: cAbi, functionName: "eval", args: [chipId, bytesToHex(pack(callInput(c)))] }) as Hex);
  const want = referenceOutcome(c);
  if (((o[0] & 1) === 1) !== want.win || ((o[0] & 2) === 0) !== want.loss) throw new Error("ruling chip disagrees with the reference");
}
for (const [l, e, t, s] of [[true, 5000n, 5500n, 4800n], [false, 5000n, 4000n, 5100n], [true, 61037900n, 64089795n, 59206763n]] as const) {
  const o = hexToBytes(await pc.readContract({ address: CPU, abi: cAbi, functionName: "eval", args: [scoreChipId, bytesToHex(pack(scoreInput(l, e, t, s)))] }) as Hex);
  if ((o[0] | ((o[1] & 0x03) << 8)) !== referencePoints(l, e, t, s)) throw new Error("score chip disagrees with the reference");
}
console.log("  both chips agree with the reference on chain");

// the pools' USD side is what subscribers pay in
const usdSide = async (p: Pool) => pc.readContract({ address: p.pool, abi: poolAbi, functionName: p.asset === 1 ? "token0" : "token1" });
const usd = (process.argv.includes("--usd") ? process.argv[process.argv.indexOf("--usd") + 1] : await usdSide(pools.find((p) => p.symbol === "OKB") ?? pools[0])) as Address;
const feeds = pools.map((p) => ({ pool: p.pool, assetIs0: p.asset === 0, dec0: p.dec0, dec1: p.dec1, decimals: p.decimals, window: p.twap ?? 60 }));
const PT = (await wait("deploy PoolTape", await wc.deployContract({ abi: art.PoolTape.abi, bytecode: art.PoolTape.bytecode, args: [feeds] }))).contractAddress!;
const rcpt = await wait("deploy Receipts", await wc.deployContract({ abi: art.Receipts.abi, bytecode: art.Receipts.bytecode, args: [usd, CPU, chipId, scoreChipId, acct.address] }));
const R = rcpt.contractAddress!;
const w = (fn: string, args: unknown[]) => wc.writeContract({ address: R, abi: art.Receipts.abi, functionName: fn, args } as any);
for (const p of pools) await wait(`list ${p.symbol}`, await w("listToken", [p.symbol, p.decimals]));
await wait("lock prices to the pools (setPoolTape)", await w("setPoolTape", [PT]));
await wait("first snapshot from the pools", await w("pullSnapshot", []));
Object.assign(out, { usd, poolTape: PT, receipts: R, startBlock: String(rcpt.blockNumber), tokens: pools.map((p) => ({ symbol: p.symbol, decimals: p.decimals })), spentOkb: formatEther(await spent()) }); save();
console.log(`\nReceipts ${R}\nprocessor ${CPU}, ruling chip #${chipId}, score chip #${scoreChipId}\nPoolTape ${PT}, USD ${usd}\nspent ${out.spentOkb} OKB -> ${file.pathname}`);
