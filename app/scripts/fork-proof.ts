// Mainnet-fork proof, free: runs the Receipts chip on the REAL TapeOut contracts of X Layer mainnet, inside a
// local fork (anvil --fork-url), with anvil's test funds. Nothing is sent to X Layer, nothing is spent.
//   anvil --fork-url https://rpc.xlayer.tech --chain-id 196 --port 8546 &
//   RPC=http://127.0.0.1:8546 npx tsx scripts/fork-proof.ts
// Steps: create a "Receipts" processor with the real TapeOut factory, mint the NAND it burns, tape out the >= cell
// and the ruling chip (REF), check eval() on 500 random calls against the reference, deploy Receipts.sol against
// that processor, post a price tape read from the real X Layer pools at the fork block, and rule one call. Then switch
// to trustless mode: PoolTape reads the same pools on chain, and the keeper can no longer post prices.
// Writes deploy/fork-proof.json, which the write-up links.
import { createPublicClient, createWalletClient, http, parseAbi, formatEther, bytesToHex, hexToBytes, decodeEventLog, type Hex, type Address } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { readFileSync, writeFileSync } from "node:fs";
import { cellGE, cellCall, callInput, referenceOutcome, cellSubMux, cellScore, scoreInput, referencePoints, PW, SW, QB } from "../src/core/scorer.ts";
import { pack } from "../src/core/chip.ts";
import { readTape, type Pool } from "../src/core/prices.ts";

const RPC = process.env.RPC ?? "http://127.0.0.1:8546";
const FACTORY = "0x1f09daefa827f02cbb40967cc91b259763760761" as Address;
const chain = { id: 196, name: "X Layer (fork)", nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } };
const pc = createPublicClient({ chain, transport: http(RPC, { timeout: 60_000 }) });
const acct = privateKeyToAccount("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"); // anvil #0, fork-only funds
const wc = createWalletClient({ account: acct, chain, transport: http(RPC) });
const rpc = (method: string, params: unknown[]) => fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((r) => r.json());
const art = JSON.parse(readFileSync(new URL("../deploy/artifacts.json", import.meta.url), "utf8"));
const pools: Pool[] = JSON.parse(readFileSync(new URL("../deploy/pools.xlayer.json", import.meta.url), "utf8"));
const factoryAbi = parseAbi(["function deployFee() view returns (uint256)", "function cpuCount() view returns (uint256)", "function createCPU(string,string,string,uint256,uint256) payable returns (address,address)", "event CPUCreated(address indexed circuits, address indexed transistors, address indexed creator, string name, uint256 supply, uint256 mintPrice)"]);
const trAbi = parseAbi(["function mint(uint256 id, uint256 amount) payable", "function protocolFee() view returns (uint256)"]);
const cAbi = parseAbi(["function tapeout(bytes nl, uint32 nIn, uint32 nOut) payable returns (uint256)", "function TAPEOUT_FEE() view returns (uint256)", "function eval(uint256 id, bytes inputs) view returns (bytes)", "function circuitInfo(uint256) view returns (uint32,uint32,uint32,uint32)", "event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)"]);

const id = await pc.getChainId();
const head = await pc.getBlockNumber();
if (!(await pc.getCode({ address: FACTORY }))) throw new Error("No TapeOut factory here: is this a fork of X Layer mainnet?");
// refuse a real network: anvil answers anvil_nodeInfo, X Layer does not
const node = await rpc("anvil_nodeInfo", []);
if (node.error) throw new Error("refusing: this RPC is not a local anvil fork");
console.log(`fork of chain ${id} at block ${head} (forked from ${node.result?.forkConfig?.forkUrl ?? "?"})`);
const out: any = { what: "Receipts chip on the real TapeOut contracts, X Layer mainnet fork", forkBlock: String(head), at: new Date().toISOString(), factory: FACTORY, txs: [] };
const save = () => writeFileSync(new URL("../deploy/fork-proof.json", import.meta.url), JSON.stringify(out, null, 1));
const wait = async (what: string, hash: Hex) => { const r = await pc.waitForTransactionReceipt({ hash }); if (r.status !== "success") throw new Error(`${what} reverted`); out.txs.push({ what, gas: String(r.gasUsed) }); console.log(`  ${what} (${r.gasUsed} gas)`); return r; };

const deployFee = await pc.readContract({ address: FACTORY, abi: factoryAbi, functionName: "deployFee" });
const r1 = await wait("createCPU Receipts", await wc.writeContract({ address: FACTORY, abi: factoryAbi, functionName: "createCPU", args: ["Receipts", "RCPT", "Rules crypto calls: win, loss or open, from the window's high and low.", 10000n, 0n], value: deployFee }));
const ev = r1.logs.map((l) => { try { return decodeEventLog({ abi: factoryAbi, ...l }); } catch { return null; } }).find((x) => x?.eventName === "CPUCreated") as any;
const CPU = ev.args.circuits as Address, TR = ev.args.transistors as Address;
out.processor = CPU; out.transistors = TR; save();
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
out.cells = { ge: String(geId), sub32: String(sub32), sub33: String(sub33) }; out.chipId = String(chipId); out.scoreChipId = String(scoreChipId);
out.circuitInfo = (await pc.readContract({ address: CPU, abi: cAbi, functionName: "circuitInfo", args: [chipId] })).map(String);
save();

// eval on the real processor vs the plain-code reference
let seed = 42; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed; };
let agree = 0; const N = 500;
for (let i = 0; i < N; i++) {
  const p = () => BigInt(1 + (rnd() % 100000));
  const a = p(), b = p();
  const c = { valid: rnd() % 10 !== 0, long: rnd() % 2 === 0, max: a > b ? a : b, min: a > b ? b : a, target: p(), stop: p() };
  const o = hexToBytes(await pc.readContract({ address: CPU, abi: cAbi, functionName: "eval", args: [chipId, bytesToHex(pack(callInput(c)))] }) as Hex);
  const want = referenceOutcome(c);
  if (((o[0] & 1) === 1) === want.win && ((o[0] & 2) === 0) === want.loss) agree++;
}
out.evalVsReference = `${agree}/${N}`; save();
let sAgree = 0; const SN = 100;
for (let i = 0; i < SN; i++) {
  const long = rnd() % 2 === 0, e = BigInt(1000 + (rnd() % 1_000_000)), a = BigInt(1 + (rnd() % 500_000)), b = BigInt(1 + (rnd() % 900));
  const t = long ? e + a : e - a > 0n ? e - a : 1n, s = long ? (e - b > 0n ? e - b : 1n) : e + b;
  if (long ? !(t > e && s < e) : !(t < e && s > e)) { sAgree++; continue; }
  const o = hexToBytes(await pc.readContract({ address: CPU, abi: cAbi, functionName: "eval", args: [scoreChipId, bytesToHex(pack(scoreInput(long, e, t, s)))] }) as Hex);
  if ((o[0] | ((o[1] & 0x03) << 8)) === referencePoints(long, e, t, s)) sAgree++;
}
out.scoreVsReference = `${sAgree}/${SN}`; save();
console.log(`  score chip eval() on the real processor vs reference: ${sAgree}/${SN}`);
if (sAgree !== SN) throw new Error("score chip disagrees with the reference");
console.log(`  eval() on the real processor vs reference: ${agree}/${N}`);
if (agree !== N) throw new Error("chip disagrees with the reference");

// Receipts.sol against the real processor, with a price tape read from the real pools at the fork block
const usd = (await wait("deploy TestUSDT", await wc.deployContract({ abi: art.TestUSDT.abi, bytecode: art.TestUSDT.bytecode }))).contractAddress!;
const R = (await wait("deploy Receipts", await wc.deployContract({ abi: art.Receipts.abi, bytecode: art.Receipts.bytecode, args: [usd, CPU, chipId, scoreChipId, acct.address] }))).contractAddress!;
const rAbi = art.Receipts.abi;
const w = (fn: string, args: unknown[]) => wc.writeContract({ address: R, abi: rAbi, functionName: fn, args } as any);
for (const p of pools) await wait(`list ${p.symbol}`, await w("listToken", [p.symbol, p.decimals]));
const t = await readTape(pc as any, pools, head);
out.tape = { block: String(t.block), prices: Object.fromEntries(pools.map((p, i) => [p.symbol, t.prices[i] / 10 ** p.decimals])), how: t.how };
await wait("postSnapshot (real pools)", await w("postSnapshot", [t.block, t.prices]));
const ruled = await pc.readContract({ address: R, abi: rAbi, functionName: "rule", args: [true, Math.round(t.prices[0] * 1.06), Math.round(t.prices[0] * 0.99), Math.round(t.prices[0] * 1.05), Math.round(t.prices[0] * 0.97)] }) as [boolean, boolean];
out.sampleRuling = { call: "LONG BTC, target +5%, stop -3%, high +6%, low -1%", win: ruled[0], loss: ruled[1] };
// Trustless mode: Receipts reads the real pools itself through PoolTape, and the keeper can no longer post prices
const feeds = pools.map((p) => ({ pool: p.pool, assetIs0: p.asset === 0, dec0: p.dec0, dec1: p.dec1, decimals: p.decimals, window: p.twap ?? 60 }));
const PT = (await wait("deploy PoolTape (real pools)", await wc.deployContract({ abi: art.PoolTape.abi, bytecode: art.PoolTape.bytecode, args: [feeds] }))).contractAddress!;
await wait("setPoolTape", await w("setPoolTape", [PT]));
await rpc("evm_increaseTime", [31]); await rpc("evm_mine", []);
const pulled = await wait("pullSnapshot (contract reads the pools)", await w("pullSnapshot", []));
const ps = await pc.readContract({ address: R, abi: rAbi, functionName: "snapCount" }) as bigint;
const onchain = await Promise.all(pools.map((_, i) => pc.readContract({ address: R, abi: rAbi, functionName: "priceAt", args: [ps, BigInt(i)] }) as Promise<number>));
const offchain = (await readTape(pc as any, pools, pulled.blockNumber)).prices;
const dev = onchain.map((p, i) => Math.abs(Number(p) - offchain[i]) / offchain[i]);
out.trustlessTape = { poolTape: PT, block: String(pulled.blockNumber), onchain: Object.fromEntries(pools.map((p, i) => [p.symbol, Number(onchain[i]) / 10 ** p.decimals])), maxDeviationVsKeeperMath: Math.max(...dev) };
let keeperBlocked = false;
try { await pc.simulateContract({ account: acct, address: R, abi: rAbi, functionName: "postSnapshot", args: [0n, t.prices] }); } catch { keeperBlocked = true; }
out.trustlessTape.keeperCanPostPrices = !keeperBlocked;
console.log(`  trustless tape: ${pools.map((p, i) => `${p.symbol} ${Number(onchain[i]) / 10 ** p.decimals}`).join(", ")}; max deviation from the keeper's math ${(Math.max(...dev) * 100).toFixed(4)}%; keeper blocked: ${keeperBlocked}`);
if (Math.max(...dev) > 0.0005 || !keeperBlocked) throw new Error("trustless tape check failed");
out.receipts = R; out.result = "pass"; save();
console.log(`  tape at block ${t.block}: ${pools.map((p, i) => `${p.symbol} ${t.prices[i] / 10 ** p.decimals}`).join(", ")}`);
console.log(`  Receipts.rule() through the real processor: win=${ruled[0]} loss=${ruled[1]}`);
console.log(`\npass: processor ${CPU}, chip #${chipId}. Fork-only, nothing spent. -> deploy/fork-proof.json`);
