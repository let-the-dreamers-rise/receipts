// Local demo data for the film: four fictional callers, each sealing a run of short, tight calls on the sim tape,
// so the leaderboard, equity curves and the feed have a real history of wins and losses.
//   RECEIPTS=0x… USD=0x… DRAND_INFO='…' npx tsx scripts/seed-demo.ts
import { createPublicClient, createWalletClient, http, type Address } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { receiptsAbi } from "../src/core/abi.ts";
import * as C from "../src/core/call.ts";
import { roundAt, type DrandInfo } from "../src/core/drand.ts";
const RPC = "http://127.0.0.1:8545", R = process.env.RECEIPTS as Address, INFO: DrandInfo = JSON.parse(process.env.DRAND_INFO!);
const chain = { id: 31337, name: "local", nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } };
const pc = createPublicClient({ chain, transport: http(RPC) });
const keys = ["0x92db14e403b83dfe3df233f83dfa3a0d7096f21ca9b0d6d6b8d88b2b4ec1564e", "0x4bbbf85ce3377467afe5d46f804f221813b2bb87f24d81f60f1fcdbf7cbf4356", "0xdbda1821b80551c9d65939329250298aa3472ba22feea921c0cf5d620ea67b97", "0x2a871d0798f97d79848a013d4936a73bf4cc922c825d33c1cf7073dff6d409c6"] as const;
const who = [["@okb_maxi", 25], ["@range_trader", 40], ["@slow_hands", 0], ["@vol_hunter", 15]] as const;
const notes = ["Reclaimed the range high on volume.", "Funding flipped negative, squeeze setup.", "Breakdown retest, fading the bounce.", "Tight base, expecting expansion.", "Lower high on the 4h, short the rip.", "Higher low held twice."];
const read = (fn: string, args: unknown[] = []) => pc.readContract({ address: R, abi: receiptsAbi, functionName: fn as any, args: args as any }) as Promise<any>;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let seed = Number(process.env.SEED ?? 29); const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const accts = keys.map((k) => privateKeyToAccount(k));
for (let i = 0; i < accts.length; i++) {
  const w = createWalletClient({ account: accts[i], chain, transport: http(RPC) });
  const h = await w.writeContract({ address: R, abi: receiptsAbi, functionName: "join", args: [who[i][0], BigInt(who[i][1] * 1e6)] } as any);
  await pc.waitForTransactionReceipt({ hash: h });
}
for (let round = 0; round < Number(process.env.ROUNDS ?? 6); round++) {
  for (let i = 0; i < accts.length; i++) {
    const w = createWalletClient({ account: accts[i], chain, transport: http(RPC) });
    const snap = Number(await read("snapCount")), token = Math.floor(rnd() * 4), entry = Number(await read("priceAt", [BigInt(snap), BigInt(token)]));
    const long = rnd() > 0.45, skill = [0.72, 0.5, 0.6, 0.35][i];
    const rr = 1 + Math.floor(rnd() * 3), risk = 0.004 + rnd() * 0.002, reward = risk * rr * (rnd() < skill ? 0.7 : 1.3);
    const target = Math.round(entry * (long ? 1 + reward : 1 - reward)), stop = Math.round(entry * (long ? 1 - risk : 1 + risk));
    const body = C.newBody({ token, long, target, stop, horizon: 900, note: notes[Math.floor(rnd() * notes.length)] });
    const rr2 = roundAt(Math.floor(Date.now() / 1000) + 6, INFO);
    const { sealed } = await C.sealBody(body, rr2, INFO);
    const h = await w.writeContract({ address: R, abi: receiptsAbi, functionName: "sealCall", args: [C.commitmentOf(accts[i].address, body), BigInt(rr2), sealed, "0x"] } as any);
    await pc.waitForTransactionReceipt({ hash: h });
    console.log(`${who[i][0]} ${long ? "LONG" : "SHORT"} t${token} entry ${entry} target ${target} stop ${stop}`);
  }
  await sleep(25_000);
}
console.log("seeded; the keeper reveals and rules them over the next minutes");
