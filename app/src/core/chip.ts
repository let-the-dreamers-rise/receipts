// TAP-02 netlists for the Sealed grading chip: builder, encoder, decoder and a reference evaluator.
// Mirrors tools/grader_gen.py (the Python spike) byte for byte; checked by scripts/chip.test.ts.
//   NAND  00 a:u24 b:u24
//   REF   02 cpu:20B id:u64 nIns:u8 nOut:u8 ins:u24*nIns
// Signals: 0 = const 0, 1 = const 1, 2..1+nIn = inputs, then each element appends its outputs.
// The circuit's outputs are the last nOut signals. Bits are packed LSB first per byte.

type El = { t: "N"; a: number; b: number } | { t: "R"; cpu: string; id: bigint; ins: number[]; nout: number };

export class Net {
  els: El[] = [];
  n: number;
  constructor(public nIn: number) { this.n = 2 + nIn; }
  inp(i: number) { return 2 + i; }
  nand(a: number, b: number) { this.els.push({ t: "N", a, b }); return this.n++; }
  ref(cpu: string, id: bigint | number, ins: number[], nout: number) {
    this.els.push({ t: "R", cpu: cpu.toLowerCase(), id: BigInt(id), ins, nout });
    const outs = Array.from({ length: nout }, (_, k) => this.n + k);
    this.n += nout;
    return outs;
  }
  encode(): Uint8Array {
    const out: number[] = [];
    const u24 = (x: number) => out.push((x >> 16) & 255, (x >> 8) & 255, x & 255);
    for (const e of this.els) {
      if (e.t === "N") { out.push(0); u24(e.a); u24(e.b); }
      else {
        out.push(2);
        for (let i = 0; i < 20; i++) out.push(parseInt(e.cpu.slice(2 + 2 * i, 4 + 2 * i), 16));
        for (let i = 7; i >= 0; i--) out.push(Number((e.id >> BigInt(8 * i)) & 255n));
        out.push(e.ins.length, e.nout);
        e.ins.forEach(u24);
      }
    }
    return Uint8Array.from(out);
  }
  static decode(b: Uint8Array, nIn: number): Net {
    const n = new Net(nIn);
    const u24 = (p: number) => (b[p] << 16) | (b[p + 1] << 8) | b[p + 2];
    let p = 0;
    while (p < b.length) {
      if (b[p] === 0) { n.nand(u24(p + 1), u24(p + 4)); p += 7; }
      else if (b[p] === 2) {
        const cpu = "0x" + Array.from(b.slice(p + 1, p + 21), (x) => x.toString(16).padStart(2, "0")).join("");
        let id = 0n; for (let i = 0; i < 8; i++) id = (id << 8n) | BigInt(b[p + 21 + i]);
        const ni = b[p + 29], no = b[p + 30];
        const ins = Array.from({ length: ni }, (_, k) => u24(p + 31 + 3 * k));
        n.ref(cpu, id, ins, no);
        p += 31 + 3 * ni;
      } else throw new Error(`unsupported element 0x${b[p].toString(16)} at byte ${p} (LATCH/stateful chips are not graders)`);
    }
    return n;
  }
}

/** A set of circuits, keyed by processor + id, for flattening and evaluation. */
export class Registry {
  c = new Map<string, { net: Net; nOut: number }>();
  key(cpu: string, id: bigint | number) { return `${cpu.toLowerCase()}:${BigInt(id)}`; }
  add(cpu: string, id: bigint | number, net: Net, nOut: number) { this.c.set(this.key(cpu, id), { net, nOut }); }
  get(cpu: string, id: bigint | number) {
    const x = this.c.get(this.key(cpu, id));
    if (!x) throw new Error(`unknown circuit ${cpu} #${id}`);
    return x;
  }
  flatGates(net: Net): number {
    let g = 0;
    for (const e of net.els) g += e.t === "N" ? 1 : this.flatGates(this.get(e.cpu, e.id).net);
    return g;
  }
  run(net: Net, nOut: number, ins: boolean[]): boolean[] {
    const s: boolean[] = [false, true, ...ins];
    for (const e of net.els) {
      if (e.t === "N") s.push(!(s[e.a] && s[e.b]));
      else {
        const sub = this.get(e.cpu, e.id);
        s.push(...this.run(sub.net, e.nout, e.ins.map((x) => s[x])));
      }
    }
    return s.slice(s.length - nOut);
  }
}

export const pack = (bits: boolean[]) => {
  const b = new Uint8Array((bits.length + 7) >> 3);
  bits.forEach((v, i) => { if (v) b[i >> 3] |= 1 << (i & 7); });
  return b;
};
export const unpack = (b: Uint8Array, n: number) => Array.from({ length: n }, (_, i) => ((b[i >> 3] ?? 0) >> (i & 7) & 1) === 1);

// ---- the cells (one-time tapeouts on a processor) ----
const XOR = (n: Net, a: number, b: number) => { const t = n.nand(a, b); return n.nand(n.nand(a, t), n.nand(b, t)); };

/** question cell: ins k0,k1,v,r0,r1 -> c (attempted and correct), nw (NOT (attempted and wrong)). 15 NAND. */
export function cellQC() {
  const n = new Net(5); const [k0, k1, v, r0, r1] = [0, 1, 2, 3, 4].map((i) => n.inp(i));
  const t0 = XOR(n, k0, r0), t1 = XOR(n, k1, r1);
  const ne = n.nand(n.nand(t0, t0), n.nand(t1, t1));
  const eq = n.nand(ne, ne); const g = n.nand(v, eq); n.nand(g, g); n.nand(v, ne);
  return n;
}
export function cellFA() {
  const n = new Net(3); const [a, b, ci] = [0, 1, 2].map((i) => n.inp(i));
  const n1 = n.nand(a, b), n2 = n.nand(a, n1), n3 = n.nand(b, n1), n4 = n.nand(n2, n3);
  const n5 = n.nand(n4, ci), n6 = n.nand(n4, n5), n7 = n.nand(ci, n5); n.nand(n6, n7); n.nand(n1, n5);
  return n;
}
export function cellHA() {
  const n = new Net(2); const a = n.inp(0), b = n.inp(1);
  const n1 = n.nand(a, b), n2 = n.nand(a, n1), n3 = n.nand(b, n1); n.nand(n2, n3); n.nand(n1, n1);
  return n;
}
export const W = 11; // score width: two's complement, -1024..1023 (NEET 180 Qs: -180..720)
export function cellBUF(w = W) {
  const n = new Net(w);
  const t = Array.from({ length: w }, (_, i) => n.nand(n.inp(i), n.inp(i)));
  t.forEach((x) => n.nand(x, x));
  return n;
}
export const CELLS = [
  { name: "qc", make: cellQC, nIn: 5, nOut: 2 },
  { name: "fa", make: cellFA, nIn: 3, nOut: 2 },
  { name: "ha", make: cellHA, nIn: 2, nOut: 2 },
  { name: "buf", make: () => cellBUF(W), nIn: W, nOut: W },
] as const;
export type CellIds = { qc: bigint; fa: bigint; ha: bigint; buf: bigint };

/**
 * NEET marking chip for N questions: +4 correct, -1 wrong, 0 blank, as an 11-bit two's complement score.
 * Input layout: key bits [0, 2N) as (k0,k1) per question, then per question (r0, r1, v) from 2N.
 * score = 4*correct - wrong = 4c + popcount(nw) - N, where nw = NOT wrong. The -N is a constant
 * folded in as bits, and a column-compression tree of FA/HA cells adds it all up. Zero own NAND:
 * every gate lives in the four cells, reused through REF.
 */
export function grader(N: number, cpu: string, ids: CellIds) {
  const n = new Net(5 * N);
  const cols: number[][] = Array.from({ length: W }, () => []);
  for (let i = 0; i < N; i++) {
    const k0 = n.inp(2 * i), k1 = n.inp(2 * i + 1);
    const r0 = n.inp(2 * N + 3 * i), r1 = n.inp(2 * N + 3 * i + 1), v = n.inp(2 * N + 3 * i + 2);
    const [c, nw] = n.ref(cpu, ids.qc, [k0, k1, v, r0, r1], 2);
    cols[2].push(c); cols[0].push(nw);
  }
  const k = ((1 << W) - N) % (1 << W);
  for (let b = 0; b < W; b++) if ((k >> b) & 1) cols[b].push(1);
  for (let b = 0; b < W; b++) {
    while (cols[b].length > 1) {
      let s: number, co: number;
      if (cols[b].length >= 3) { const [x, y, z] = cols[b].splice(0, 3); [s, co] = n.ref(cpu, ids.fa, [x, y, z], 2); }
      else { const [x, y] = cols[b].splice(0, 2); [s, co] = n.ref(cpu, ids.ha, [x, y], 2); }
      cols[b].push(s);
      if (b + 1 < W) cols[b + 1].push(co);
    }
  }
  n.ref(cpu, ids.buf, Array.from({ length: W }, (_, b) => cols[b][0] ?? 0), W);
  return n;
}

/** Chip input bits for one sheet. key[q], resp[q]: choice 0..3; resp bit 2 = attempted. Same as SealedExams.grade. */
export function chipInput(keyChoices: number[], responses: Uint8Array): Uint8Array {
  const N = keyChoices.length;
  const bits = new Array<boolean>(5 * N).fill(false);
  for (let q = 0; q < N; q++) {
    bits[2 * q] = (keyChoices[q] & 1) === 1; bits[2 * q + 1] = (keyChoices[q] & 2) === 2;
    const r = responses[q];
    bits[2 * N + 3 * q] = (r & 1) === 1; bits[2 * N + 3 * q + 1] = (r & 2) === 2; bits[2 * N + 3 * q + 2] = (r & 4) === 4;
  }
  return pack(bits);
}
export function decodeScore(out: Uint8Array) {
  const raw = out[0] | ((out[1] & 7) << 8);
  return raw >= 1024 ? raw - 2048 : raw;
}
export function referenceScore(keyChoices: number[], responses: Uint8Array) {
  let s = 0;
  keyChoices.forEach((k, q) => { const r = responses[q]; if (r & 4) s += (r & 3) === k ? 4 : -1; });
  return s;
}
