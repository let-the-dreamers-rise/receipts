import { Net, Registry } from "../src/core/chip.ts";
import { cellGE, cellSubMux, cellScore, referencePoints, scoreInput, PW, SW, QB } from "../src/core/scorer.ts";
const CPU = "0x" + "22".repeat(20);
const R = new Registry();
const add = (id: bigint, n: Net, nIn: number, nOut: number) => { const d = Net.decode(n.encode(), nIn); R.add(CPU, id, d, nOut); return d; };
add(1n, cellGE(), 2 * PW, 1); add(2n, cellSubMux(PW), 2 * PW, PW + 1); add(3n, cellSubMux(SW), 2 * SW, SW + 1);
const sc = cellScore(CPU, { ge: 1n, sub32: 2n, sub33: 3n });
const net = add(4n, sc, 1 + 3 * PW, QB);
console.log(`sub32 ${cellSubMux(PW).els.length} NAND, sub33 ${cellSubMux(SW).els.length} NAND; score chip ${sc.els.length} elements, ${R.flatGates(net)} flat gates, ${sc.encode().length} bytes`);
const val = (bits: boolean[]) => bits.reduce((s, b, i) => s + (b ? 1 << i : 0), 0);
let bad = 0, n = 0;
const r32 = () => BigInt(Math.floor(Math.random() * 2 ** 32));
for (let t = 0; t < 6000; t++) {
  const long = Math.random() < 0.5;
  let entry: bigint, target: bigint, stop: bigint;
  if (t < 2000) { entry = BigInt(100 + Math.floor(Math.random() * 50)); const a = BigInt(1 + Math.floor(Math.random() * 60)), b = BigInt(1 + Math.floor(Math.random() * 99)); target = long ? entry + a : entry - a; stop = long ? entry - b : entry + b; if (stop <= 0n) stop = 1n; }
  else { entry = r32() / 2n + 1000n; const a = BigInt(Math.floor(Math.random() * Number(entry / 2n))) + 1n, b = BigInt(Math.floor(Math.random() * Number(entry / (t % 3 ? 2n : 200n)))) + 1n; target = long ? entry + a : entry - a; stop = long ? entry - b : entry + b; }
  if (target >= 2n ** 32n || target < 0n || stop >= 2n ** 32n || stop < 0n) continue;
  const got = val(R.run(net, QB, scoreInput(long, entry, target, stop))), want = referencePoints(long, entry, target, stop);
  if (got !== want) { bad++; if (bad < 6) console.log("MISMATCH", { long, entry, target, stop, got, want }); }
  n++;
}
console.log(`${n} random calls, ${bad} mismatches`);
if (bad) process.exit(1);
