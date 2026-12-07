import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { C, F } from '../theme';
import { Line, Kicker, prog, Stage, ease } from '../ui';
import { lb } from './S1Cold';
import { FACTS, R, px } from '../facts';
import { mulberry32 } from '../lib/helpers/rand';

const COLS = 42, ROWS = 28; // 1,176 gates
const rnd = mulberry32(7);
const DEPTH = Array.from({ length: COLS * ROWS }, (_, i) => (i % COLS) / COLS * 0.8 + rnd() * 0.2); // wave left->right, a little scatter
// score chip: 126 x 65 = 8,190 cells (8,145 gates), swept top-left to bottom-right
const rnd2 = mulberry32(11);
const DEPTH2 = Array.from({ length: 126 * 65 }, (_, i) => ((i % 126) / 126 * 0.6 + Math.floor(i / 126) / 65 * 0.25) + rnd2() * 0.15);
const bits = (v: number) => (v >>> 0).toString(2).padStart(32, '0');

export const S7Chip: React.FC<{ b0: number }> = ({ b0 }) => {
  const f = useCurrentFrame(); const B = lb(b0);
  const c = FACTS.ruled, t = FACTS.tokens[c.token], d = t.decimals;
  const won = c.state === 'won', pts = won ? c.points : -64, VC = won ? C.win : C.loss, VW = won ? 'WIN' : 'LOSS', vw = won ? 'win' : 'loss';
  const inputs: [string, number | string][] = [['long', c.long ? 1 : 0], ['hi', c.hi], ['lo', c.lo], ['target', c.target], ['stop', c.stop]];
  const wave = prog(f, B(8), B(30) - B(8), (x) => x);
  const drop = B(32), post = f >= drop;
  const slam = post ? Math.exp(-(f - drop) / 5) : 0;
  const tension = prog(f, B(26), B(32) - B(26), (x) => x * x);
  const cell = 17, gap = 5;
  const score = f >= B(22), wave2 = prog(f, B(22), B(30) - B(22), (x) => x);
  const who = (FACTS.callers as Record<string, { handle: string }>)[String(c.caller).toLowerCase()]?.handle ?? '';
  return (
    <Stage glow={0.25 + tension * 0.6 + slam * 1.5} glowX={64} glowY={50}>
      <AbsoluteFill style={{ transform: `scale(${1 + 0.04 * tension + 0.035 * slam})` }}>
        <div style={{ position: 'absolute', left: 120, top: 110 }}><Kicker text="03 · Ruled by a TapeOut chip" at={4} /></div>
        <div style={{ position: 'absolute', right: 120, top: 100, textAlign: 'right', fontFamily: F.mono, opacity: prog(f, 6, 14) }}><div style={{ fontSize: 30, color: C.fg }}>Call #{String(c.id).padStart(4, '0')}{who ? ` · ${who}` : ''}</div><div style={{ fontSize: 20, color: C.faint, marginTop: 8, letterSpacing: '0.08em' }}>the call we just sealed · {c.long ? 'LONG' : 'SHORT'} {t.symbol}</div></div>
        {/* inputs */}
        <div style={{ position: 'absolute', left: 120, top: 210, width: 560, opacity: post ? 1 - prog(f, drop, 8) : 1 }}>
          {inputs.map(([k, v], i) => {
            const p = prog(f, B(2 + i), 14);
            return (
              <div key={k} style={{ opacity: p, transform: `translateX(${(1 - p) * -30}px)`, marginBottom: 26 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: F.mono, fontSize: 22 }}><span style={{ color: C.muted }}>{k}</span><span style={{ color: C.fg }}>{k === 'long' ? (v ? 'LONG' : 'SHORT') : px(v as number, d)}</span></div>
                <div style={{ fontFamily: F.mono, fontSize: 15, color: C.seal, opacity: 0.75, letterSpacing: '0.12em', marginTop: 4 }}>{k === 'long' ? String(v) : bits(v as number).split('').map((b, j) => (prog(f, B(2 + i) + j * 0.6, 3) > 0.5 ? b : '·')).join('')}</div>
              </div>
            );
          })}
        </div>
        {/* gates */}
        <div style={{ position: 'absolute', left: 800, top: 170, width: COLS * (cell + gap), display: 'flex', flexWrap: 'wrap', gap: score ? 2 : gap, opacity: post ? 1 - prog(f, drop, 10) * 0.75 : prog(f, B(6), 20) }}>
          {!score && DEPTH.map((dp, i) => {
            const lit = wave >= dp ? Math.exp(-(wave - dp) * 9) : 0;
            const on = wave >= dp;
            return <div key={i} style={{ width: cell, height: cell, borderRadius: 4, background: on ? `rgba(255,181,71,${0.16 + 0.84 * lit})` : 'rgba(255,255,255,.045)', boxShadow: lit > 0.5 ? `0 0 ${12 * lit}px rgba(255,181,71,${lit})` : undefined }} />;
          })}
          {score && DEPTH2.map((dp, i) => {
            const lit = wave2 >= dp ? Math.exp(-(wave2 - dp) * 14) : 0;
            const on = wave2 >= dp;
            return <div key={i} style={{ width: 5.5, height: 5.5, borderRadius: 1.5, background: on ? `rgba(62,224,143,${0.14 + 0.86 * lit})` : 'rgba(255,255,255,.04)' }} />;
          })}
        </div>
        <div style={{ position: 'absolute', left: 800, top: 170 + ROWS * (cell + gap) + 14, fontFamily: F.mono, fontSize: 19, color: C.faint, opacity: prog(f, B(8), 14) * (post ? 0 : 1) }}>
          {score ? `${Math.round(wave2 * 8145).toLocaleString('en-US')} / 8,145 NAND gates · score chip #${FACTS.scoreChipId ?? 3} on TapeOut` : `${Math.round(wave * 1176).toLocaleString('en-US')} / 1,176 NAND gates · ruling chip #${FACTS.chipId ?? 2} on TapeOut`}
        </div>
        {!post && <div style={{ position: 'absolute', left: 120, bottom: 120, width: 1500 }}>
          <Line parts={['A public TapeOut chip,', { em: '1,176 NAND gates,' }, 'rules win or loss.']} at={B(10)} size={60} out={B(21)} />
        </div>}
        {!post && f >= B(22) && <div style={{ position: 'absolute', left: 120, bottom: 120, width: 1500 }}>
          <Line parts={['A second chip, 8,145 gates,', { em: 'computes the score.' }]} at={B(22)} size={60} out={B(31)} />
        </div>}
        {/* verdict at the drop */}
        {post && <AbsoluteFill style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ fontFamily: F.sans, fontWeight: 760, fontSize: 250, letterSpacing: '-0.06em', color: VC, transform: `scale(${interpolate(slam, [0, 1], [1, 1.25])})`, textShadow: `0 0 ${60 * slam + 30}px ${won ? 'rgba(62,224,143,.45)' : 'rgba(255,92,92,.45)'}` }}>{VW}</div>
          <div style={{ fontFamily: F.mono, fontSize: 72, color: C.fg, marginTop: -6 }}>{R(pts)}</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'auto auto', columnGap: 40, rowGap: 10, marginTop: 44, fontFamily: F.mono, fontSize: 26 }}>
            {[['your browser', vw + ' · ' + R(pts)], ['chain eval()', vw + ' · ' + R(pts)], ['plain-code reference', vw + ' · ' + R(pts)], ['recorded on X Layer', (won ? 'won' : 'lost') + ' · ' + R(pts)]].map(([k, v], i) => {
              const p = prog(f, drop + 12 + i * 15, 10, ease);
              return <React.Fragment key={k}><span style={{ color: C.muted, opacity: p, textAlign: 'right' }}>{k}</span><span style={{ color: VC, opacity: p }}>✓ {v}</span></React.Fragment>;
            })}
          </div>
        </AbsoluteFill>}
      </AbsoluteFill>
    </Stage>
  );
};
