// Writes contracts/test/fixtures/receipts.json: the two ruling cells (REF cpu = zero placeholder, patched in the
// test to the processor's address) and random vectors with the reference outcome.
import { writeFileSync } from "node:fs";
import { toHex } from "viem";
import { cellGE, cellCall, referenceOutcome, cellSubMux, cellScore, referencePoints, PW, SW } from "../src/core/scorer";

const ZERO = "0x0000000000000000000000000000000000000000";
const ge = cellGE(), call = cellCall(ZERO, { ge: 1n });
let seed = 7;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed; };
const p = () => BigInt(1000 + (rnd() % 4000));
const vectors = Array.from({ length: 40 }, () => {
  const c = { valid: true, long: rnd() % 2 === 0, max: 0n, min: 0n, target: p(), stop: p() };
  const a = p(), b = p(); c.max = a > b ? a : b; c.min = a > b ? b : a;
  const o = referenceOutcome(c);
  return { long: c.long, hi: Number(c.max), lo: Number(c.min), target: Number(c.target), stop: Number(c.stop), win: o.win, loss: o.loss };
});
const out = {
  ge: { hex: toHex(ge.encode()), nIn: 64, nOut: 1 },
  call: { hex: toHex(call.encode()), nIn: 130, nOut: 2 },
  vectors,
  sub32: { hex: toHex(cellSubMux(PW).encode()), nIn: 2 * PW, nOut: PW + 1 },
  sub33: { hex: toHex(cellSubMux(SW).encode()), nIn: 2 * SW, nOut: SW + 1 },
  score: { hex: toHex(cellScore(ZERO, { ge: 1n, sub32: 3n, sub33: 4n }).encode()), nIn: 97, nOut: 10 },
  points: Array.from({ length: 12 }, () => {
    const long = rnd() % 2 === 0, entry = 1000 + (rnd() % 9000), a = 1 + (rnd() % 3000), b = 1 + (rnd() % 900);
    const target = long ? entry + a : entry - a, stop = long ? entry - b : entry + b;
    return { long, entry, target, stop, points: referencePoints(long, BigInt(entry), BigInt(target), BigInt(stop)) };
  }),
};
writeFileSync(new URL("../../contracts/test/fixtures/receipts.json", import.meta.url), JSON.stringify(out));
console.log("ge", ge.encode().length, "bytes; call", call.encode().length, "bytes;", vectors.filter(v => v.win).length, "wins", vectors.filter(v => v.loss).length, "losses");
