// The Receipts ruling chip: decides whether a crypto call won, lost or is still open, from prices on X Layer.
//   cellGE(w)   a >= b on w-bit unsigned numbers (LSB first), ripple from the low bit. 9 NAND per bit.
//   cellCall    ins: v, d, max[32], min[32], target[32], stop[32]  -> outs: win, notLoss
//               long  (d=1): target hit if max >= target; stop hit if min <= stop
//               short (d=0): target hit if min <= target; stop hit if max >= stop
//               loss = v AND stopHit; win = v AND targetHit AND NOT stopHit  (a touched stop always counts:
//               with only the window's high and low we cannot know which came first, so we take the caller's worst case)
// cellCall REFs cellGE four times and owns 16 NAND of its own.
import { Net, type Registry } from "./chip";

export const PW = 32; // price width in bits
export function cellGE(w = PW) {
  const n = new Net(2 * w);
  let prev = 1; // const 1: equal so far counts as >=
  for (let i = 0; i < w; i++) {
    const a = n.inp(i), b = n.inp(w + i);
    const nb = n.nand(b, b);
    const aNotB = n.nand(a, nb);              // !(a & !b)
    const t = n.nand(a, b);
    const x = n.nand(n.nand(a, t), n.nand(b, t)); // a xor b
    const eq = n.nand(x, x);
    const keep = n.nand(eq, prev);            // !(eq & prev)
    prev = n.nand(aNotB, keep);               // (a & !b) | (eq & prev)
  }
  // single output must be the last signal: buffer it
  const nb = n.nand(prev, prev); n.nand(nb, nb);
  return n;
}
export type CallIds = { ge: bigint };
export function cellCall(cpu: string, ids: CallIds) {
  const n = new Net(2 + 4 * PW);
  const v = n.inp(0), d = n.inp(1);
  const bus = (k: number) => Array.from({ length: PW }, (_, i) => n.inp(2 + k * PW + i));
  const [mx, mn, tg, st] = [bus(0), bus(1), bus(2), bus(3)];
  const [A] = n.ref(cpu, ids.ge, [...mx, ...tg], 1); // max >= target
  const [B] = n.ref(cpu, ids.ge, [...st, ...mn], 1); // stop >= min
  const [C] = n.ref(cpu, ids.ge, [...tg, ...mn], 1); // target >= min
  const [D] = n.ref(cpu, ids.ge, [...mx, ...st], 1); // max >= stop
  const nd = n.nand(d, d);
  const hitT = n.nand(n.nand(d, A), n.nand(nd, C));   // d ? A : C
  const hitS = n.nand(n.nand(d, B), n.nand(nd, D));   // d ? B : D
  const lossN = n.nand(v, hitS);                       // !(v & hitS)
  const loss = n.nand(lossN, lossN);
  const nhs = n.nand(hitS, hitS);
  const vt = n.nand(n.nand(v, hitT), n.nand(v, hitT)); // v & hitT
  const winN = n.nand(vt, nhs);
  n.nand(winN, winN);        // out 0: win
  n.nand(loss, loss);        // out 1: notLoss
  return n;
}
export const toBits = (x: bigint, w = PW) => Array.from({ length: w }, (_, i) => ((x >> BigInt(i)) & 1n) === 1n);
export function callInput(c: { valid: boolean; long: boolean; max: bigint; min: bigint; target: bigint; stop: bigint }) {
  return [c.valid, c.long, ...toBits(c.max), ...toBits(c.min), ...toBits(c.target), ...toBits(c.stop)];
}
export function referenceOutcome(c: { valid: boolean; long: boolean; max: bigint; min: bigint; target: bigint; stop: bigint }) {
  if (!c.valid) return { win: false, loss: false };
  const hitT = c.long ? c.max >= c.target : c.min <= c.target;
  const hitS = c.long ? c.min <= c.stop : c.max >= c.stop;
  return { win: hitT && !hitS, loss: hitS };
}
export function runCall(R: Registry, net: Net, c: Parameters<typeof callInput>[0]) {
  const [win, notLoss] = R.run(net, 2, callInput(c));
  return { win, loss: !notLoss };
}

// ---------------- the score chip: how many R a win is worth ----------------
// points = min(640, floor(reward * 64 / risk)), in 1/64 R (640 = the 10R cap). A loss is -64.
//   long:  reward = target - entry, risk = entry - stop      short: reward = entry - target, risk = stop - entry
// Built as a restoring divider: 10 subtract-and-select steps on a 33-bit remainder, each a REF to one cell.
export const SHIFT = 6;        // 1/64 R resolution
export const QB = 10;          // quotient bits (the cap 640 < 2^10)
export const SW = PW + 1;      // remainder width of the long division: the remainder stays below risk, so 2 * risk fits in 33 bits
export const CAP = 640, ONE_R = 64;
/** subMux(w): ins a[w], b[w] -> outs r[w], ge   where ge = a >= b and r = ge ? a - b : a. 16 NAND per bit. */
export function cellSubMux(w = SW) {
  const n = new Net(2 * w);
  let bin = 0; // borrow in: const 0
  const d: number[] = [];
  for (let i = 0; i < w; i++) {
    const a = n.inp(i), b = n.inp(w + i);
    const t = n.nand(a, b), x = n.nand(n.nand(a, t), n.nand(b, t));     // a ^ b
    const t2 = n.nand(x, bin), di = n.nand(n.nand(x, t2), n.nand(bin, t2)); // a ^ b ^ bin
    const na = n.nand(a, a), nx = n.nand(x, x);
    bin = n.nand(n.nand(na, b), n.nand(nx, bin));                        // (!a & b) | (!(a^b) & bin)
    d.push(di);
  }
  const ge = n.nand(bin, bin), nge = bin;
  const r = d.map((di, i) => n.nand(n.nand(ge, di), n.nand(nge, n.inp(i))));
  // outputs must be the last w+1 signals, in order: buffer them
  const nr = r.map((s) => n.nand(s, s)), nge2 = n.nand(ge, ge);
  nr.forEach((s) => n.nand(s, s)); n.nand(nge2, nge2);
  return n;
}
export type ScoreIds = { ge: bigint; sub32: bigint; sub33: bigint };
/** score chip: ins d, entry[32], target[32], stop[32] (97) -> points[10], in 1/64 R, capped at 10R */
export function cellScore(cpu: string, ids: ScoreIds) {
  const n = new Net(1 + 3 * PW);
  const d = n.inp(0), nd = n.nand(d, d);
  const bus = (k: number) => Array.from({ length: PW }, (_, i) => n.inp(1 + k * PW + i));
  const [en, tg, st] = [bus(0), bus(1), bus(2)];
  const mux = (s: number, ns: number, x: number[], y: number[]) => x.map((xi, i) => n.nand(n.nand(s, xi), n.nand(ns, y[i]))); // s ? x : y
  // reward = d ? tg - en : en - tg ; risk = d ? en - st : st - en
  const rw = n.ref(cpu, ids.sub32, [...mux(d, nd, tg, en), ...mux(d, nd, en, tg)], PW + 1).slice(0, PW);
  const rk = n.ref(cpu, ids.sub32, [...mux(d, nd, en, st), ...mux(d, nd, st, en)], PW + 1).slice(0, PW);
  // overflow (>= 16R): floor(reward / 16) >= risk
  const [big] = n.ref(cpu, ids.ge, [...rw.slice(4), 0, 0, 0, 0, ...rk], 1);
  // long division of N = reward << SHIFT by risk, QB quotient bits. With no overflow (reward < 16 * risk) the
  // quotient fits in QB bits, so the remainder starts at N >> QB = reward >> 4 (< risk) and each step brings down
  // one bit of N: bits 9..6 are reward bits 3..0, bits 5..0 are zero. The remainder stays below risk, so 33 bits do.
  // On overflow the quotient is garbage, but the cap below replaces it.
  let R = [...rw.slice(QB - SHIFT), ...Array(SW - (PW - (QB - SHIFT))).fill(0)];
  const q: number[] = Array(QB).fill(0);
  const T = [...rk, 0];
  for (let k = QB - 1; k >= 0; k--) {
    const down = k >= SHIFT ? rw[k - SHIFT] : 0;
    const o = n.ref(cpu, ids.sub33, [down, ...R.slice(0, SW - 1), ...T], SW + 1);
    R = o.slice(0, SW); q[k] = o[SW];
  }
  // capped if >= 16R, or q >= 640
  const capBits = Array.from({ length: PW }, (_, i) => ((CAP >> i) & 1 ? 1 : 0));
  const [qBig] = n.ref(cpu, ids.ge, [...q, ...Array(PW - QB).fill(0), ...capBits], 1);
  const capped = n.nand(n.nand(big, big), n.nand(qBig, qBig)); // big | qBig
  const ncap = n.nand(capped, capped);
  const out = q.map((qi, i) => ((CAP >> i) & 1 ? n.nand(ncap, n.nand(qi, qi)) /* capped | q */ : n.nand(n.nand(ncap, qi), n.nand(ncap, qi)) /* !capped & q */));
  const nb = out.map((s) => n.nand(s, s)); nb.forEach((s) => n.nand(s, s));
  return n;
}
export function referencePoints(long: boolean, entry: bigint, target: bigint, stop: bigint) {
  const reward = long ? target - entry : entry - target, risk = long ? entry - stop : stop - entry;
  const p = (reward * BigInt(ONE_R)) / risk;
  return Number(p > BigInt(CAP) ? BigInt(CAP) : p);
}
export function scoreInput(long: boolean, entry: bigint, target: bigint, stop: bigint) { return [long, ...toBits(entry), ...toBits(target), ...toBits(stop)]; }
