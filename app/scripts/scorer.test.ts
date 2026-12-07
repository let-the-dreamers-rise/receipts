import { Net, Registry } from "../src/core/chip.ts";
import { cellGE, cellCall, runCall, referenceOutcome, PW } from "../src/core/scorer.ts";
const CPU = "0x" + "22".repeat(20);
const R = new Registry();
const ge = cellGE(); R.add(CPU, 1n, Net.decode(ge.encode(), 2 * PW), 1);
const call = cellCall(CPU, { ge: 1n }); const callNet = Net.decode(call.encode(), 2 + 4 * PW); R.add(CPU, 2n, callNet, 2);
console.log(`ge32: ${ge.els.length} NAND; call cell: ${call.els.length} elements, ${R.flatGates(callNet)} flat gates, ${call.encode().length} bytes`);
const rnd = (bits = 32) => BigInt(Math.floor(Math.random() * 2 ** Math.min(bits, 30))) * (bits > 30 ? BigInt(1 + Math.floor(Math.random() * 4)) : 1n);
let bad = 0, n = 0;
// exhaustive-ish on small values to hit equality edges, plus random 32-bit
for (let t = 0; t < 20000; t++) {
  const small = t < 10000, r = () => (small ? BigInt(Math.floor(Math.random() * 6)) : rnd());
  let a = r(), b = r(); const mx = a > b ? a : b, mn = a > b ? b : a;
  const c = { valid: Math.random() < 0.9, long: Math.random() < 0.5, max: mx, min: mn, target: r(), stop: r() };
  if (t % 7 === 0) { c.max = 0xffffffffn; } if (t % 11 === 0) { c.min = 0n; }
  const got = runCall(R, callNet, c), want = referenceOutcome(c);
  if (got.win !== want.win || got.loss !== want.loss) { bad++; if (bad < 5) console.log("MISMATCH", c, got, want); }
  n++;
}
// ge exhaustive on 3-bit slices embedded
console.log(`${n} random calls, ${bad} mismatches`);
if (bad) process.exit(1);
