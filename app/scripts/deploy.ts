// Deploy Receipts to a local chain or X Layer testnet (free: faucet OKB). Refuses mainnet.
//   PRIVATE_KEY=0x… RPC=https://testrpc.xlayer.tech npx tsx scripts/deploy.ts --tokens deploy/pools.xlayer.json
//   (local) RPC=http://127.0.0.1:8545 PRIVATE_KEY=<anvil #0> npx tsx scripts/deploy.ts --tokens deploy/tokens.sim.json
// Steps: TapeOut stand-in processor (TapeOut has no code on testnet), tape out the >= cell and the ruling chip,
// check the chip on chain against the reference, deploy tUSDT and Receipts, list the tokens, write deploy/<chain>.json.
import { createPublicClient, createWalletClient, http, parseAbi, formatEther, bytesToHex, hexToBytes, decodeEventLog, type Hex, type Address } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { readFileSync, writeFileSync } from "node:fs";
import { cellGE, cellCall, callInput, referenceOutcome, cellSubMux, cellScore, scoreInput, referencePoints, PW, SW, QB } from "../src/core/scorer.ts";
import { pack } from "../src/core/chip.ts";

const args = process.argv.slice(2);
const opt = (k: string, d?: string) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const RPC = process.env.RPC ?? "https://testrpc.xlayer.tech";
const tokens: { symbol: string; decimals: number }[] = JSON.parse(readFileSync(opt("--tokens", "deploy/pools.xlayer.json")!, "utf8"));
const pc0 = createPublicClient({ transport: http(RPC) });
const id = await pc0.getChainId();
if (id === 196) { console.log("refusing: this is X Layer mainnet (costs OKB). Use testnet."); process.exit(1); }
const chain = { id, name: id === 31337 ? "local" : "X Layer testnet", nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } };
const pc = createPublicClient({ chain, transport: http(RPC, { timeout: 30_000 }) });
const acct = privateKeyToAccount(process.env.PRIVATE_KEY as Hex);
const wc = createWalletClient({ account: acct, chain, transport: http(RPC) });
const art = JSON.parse(readFileSync(new URL("../deploy/artifacts.json", import.meta.url), "utf8"));
const cAbi = parseAbi(["function tapeout(bytes nl, uint32 nIn, uint32 nOut) payable returns (uint256)", "function eval(uint256 id, bytes inputs) view returns (bytes)", "event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)"]);
console.log(`chain ${id}, deployer ${acct.address}: ${formatEther(await pc.getBalance({ address: acct.address }))} OKB`);

const out: any = { chainId: id, deployer: acct.address, at: new Date().toISOString(), txs: [] };
const file = `deploy/${id}.json`, save = () => writeFileSync(file, JSON.stringify(out, null, 1));
const wait = async (what: string, hash: Hex) => { const r = await pc.waitForTransactionReceipt({ hash }); if (r.status !== "success") throw new Error(`${what} reverted ${hash}`); out.txs.push({ what, hash, gas: String(r.gasUsed) }); save(); console.log(`  ${what}: ${hash} (${r.gasUsed} gas)`); return r; };
const deploy = async (name: string, a: unknown[] = []) => (await wait(`deploy ${name}`, await wc.deployContract({ abi: art[name].abi, bytecode: art[name].bytecode, args: a }))).contractAddress! as Address;

const CPU = opt("--processor") as Address ?? await deploy("TapeOutStandIn");
out.processor = CPU; save();
const tape = async (what: string, nl: Uint8Array, nIn: number, nOut: number) => {
  const r = await wait(`tapeout ${what}`, await wc.writeContract({ address: CPU, abi: cAbi, functionName: "tapeout", args: [bytesToHex(nl), nIn, nOut] }));
  const t = r.logs.map((l) => { try { return decodeEventLog({ abi: cAbi, ...l }); } catch { return null; } }).find((x: any) => x?.eventName === "Transfer") as any;
  return t.args.tokenId as bigint;
};
const ge = await tape("ge32 cell", cellGE().encode(), 64, 1);
const chipId = await tape("call ruling chip", cellCall(CPU, { ge }).encode(), 130, 2);
const sub32 = await tape("sub32 cell", cellSubMux(PW).encode(), 2 * PW, PW + 1);
const sub33 = await tape("sub33 cell", cellSubMux(SW).encode(), 2 * SW, SW + 1);
const scoreChipId = await tape("score chip (divider)", cellScore(CPU, { ge, sub32, sub33 }).encode(), 97, QB);
out.cells = { ge: String(ge), sub32: String(sub32), sub33: String(sub33) }; out.chipId = String(chipId); out.scoreChipId = String(scoreChipId); save();
await new Promise((r) => setTimeout(r, 15_000)); // let load-balanced RPC nodes catch up before eval
for (const [l, e, t, s] of [[true, 5000n, 5500n, 4800n], [false, 5000n, 4000n, 5100n], [true, 61037900n, 64089795n, 59206763n]] as const) {
  const o = hexToBytes(await pc.readContract({ address: CPU, abi: cAbi, functionName: "eval", args: [scoreChipId, bytesToHex(pack(scoreInput(l, e, t, s)))] }) as Hex);
  const got = o[0] | ((o[1] & 0x03) << 8), want = referencePoints(l, e, t, s);
  console.log(`  score chip on chain: ${got} vs reference ${want}`);
  if (got !== want) throw new Error("score chip disagrees with the reference");
}
// the chip on chain must agree with the reference on a spread of cases
let ok = 0;
for (let i = 0; i < 12; i++) {
  const c = { valid: true, long: i % 2 === 0, max: BigInt(5000 + i * 120), min: BigInt(4000 + i * 50), target: 5600n, stop: BigInt(4300 + (i % 3) * 200) };
  const o = hexToBytes(await pc.readContract({ address: CPU, abi: cAbi, functionName: "eval", args: [chipId, bytesToHex(pack(callInput(c)))] }) as Hex);
  const want = referenceOutcome(c);
  if (((o[0] & 1) === 1) === want.win && ((o[0] & 2) === 0) === want.loss) ok++;
}
console.log(`  chip on chain vs reference: ${ok}/12`);
if (ok !== 12) throw new Error("chip disagrees with the reference");

const usd = opt("--usd") as Address ?? await deploy("TestUSDT");
const receipts = await deploy("Receipts", [usd, CPU, chipId, scoreChipId, acct.address]);
Object.assign(out, { usd, receipts }); save();
const rAbi = art.Receipts.abi;
for (const t of tokens) await wait(`list ${t.symbol}`, await wc.writeContract({ address: receipts, abi: rAbi, functionName: "listToken", args: [t.symbol, t.decimals] }));
const keeper = process.env.KEEPER as Address | undefined;
if (keeper && keeper.toLowerCase() !== acct.address.toLowerCase()) await wait("set keeper", await wc.writeContract({ address: receipts, abi: rAbi, functionName: "setKeeper", args: [keeper, true] }));
out.startBlock = String(out.txs.length ? (await pc.getTransactionReceipt({ hash: out.txs.find((t: any) => t.what === "deploy Receipts").hash })).blockNumber : 0n);
out.tokens = tokens.map((t) => ({ symbol: t.symbol, decimals: t.decimals }));
save();
console.log(`\nReceipts ${receipts}\nprocessor ${CPU} chip #${chipId}\ntUSDT ${usd}\nstart block ${out.startBlock} -> ${file}`);
