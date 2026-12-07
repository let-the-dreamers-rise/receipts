import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C, F } from '../theme';
import { Kicker, Line, prog, Stage, ease } from '../ui';
import { lb } from './S1Cold';
import { FACTS, px } from '../facts';

export const S11Tape: React.FC<{ b0: number }> = ({ b0 }) => {
  const f = useCurrentFrame(); const B = lb(b0);
  const s = FACTS.snap, toks = FACTS.tokens as { symbol: string; decimals: number }[];
  const run = (f * 3) % 1400;
  const code = prog(f, B(3), 14, ease);
  return (
    <Stage glow={0.45}>
      <AbsoluteFill style={{ padding: '0 160px', justifyContent: 'center' }}>
        <Kicker text="06 · Prices" at={2} />
        <div style={{ height: 26 }} />
        <Line parts={['Nobody types a price.']} at={4} size={96} />
        <div style={{ height: 10 }} />
        <Line parts={[{ em: 'Not the caller. Not us.' }]} at={B(1.5)} size={96} />
        <div style={{ marginTop: 70, opacity: code, transform: `translateY(${(1 - code) * 20}px)`, fontFamily: F.mono, fontSize: 30, color: C.muted, lineHeight: 1.7 }}>
          <span style={{ color: C.seal }}>PoolTape</span>.read() <span style={{ color: C.faint }}>→</span> X Layer DEX pools <span style={{ color: C.faint }}>·</span> 60s TWAP <span style={{ color: C.faint }}>·</span> anyone can <span style={{ color: C.fg }}>pullSnapshot()</span>
        </div>
      </AbsoluteFill>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 110, height: 64, borderTop: `1px solid ${C.line}`, borderBottom: `1px solid ${C.line}`, overflow: 'hidden', opacity: prog(f, B(2), 12) }}>
        <div style={{ position: 'absolute', top: 16, left: -run, whiteSpace: 'nowrap', fontFamily: F.mono, fontSize: 26, color: C.muted }}>
          {Array.from({ length: 4 }, (_, k) => <span key={k}><span style={{ color: C.win, marginRight: 40 }}>● TAPE #{s.s}</span>{toks.map((t, i) => <span key={i} style={{ marginRight: 46 }}><b style={{ color: C.fg }}>{t.symbol}</b> {px(s.prices[i], t.decimals)}</span>)}</span>)}
        </div>
      </div>
    </Stage>
  );
};
