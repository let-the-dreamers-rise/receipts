import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C, F } from '../theme';
import { Line, prog, Stage } from '../ui';
import { lb } from './S1Cold';

const Pill: React.FC<{ n: string; t: string; at: number }> = ({ n, t, at }) => {
  const f = useCurrentFrame(); const p = prog(f, at, 14);
  return (
    <div style={{ opacity: p, transform: `translateY(${(1 - p) * 26}px)`, border: `1px solid ${C.line2}`, background: C.card, borderRadius: 18, padding: '26px 30px', width: 470 }}>
      <div style={{ fontFamily: F.mono, fontSize: 19, letterSpacing: '0.16em', color: C.seal }}>{n}</div>
      <div style={{ fontFamily: F.sans, fontSize: 34, fontWeight: 600, color: C.fg, marginTop: 12, letterSpacing: '-0.02em' }}>{t}</div>
    </div>
  );
};

export const S3Problem: React.FC<{ b0: number }> = ({ b0 }) => {
  const f = useCurrentFrame(); const B = lb(b0);
  return (
    <Stage glow={0.5}>
      <AbsoluteFill style={{ padding: '0 160px', justifyContent: 'center' }}>
        {f < B(8) && <>
          <Line parts={['Crypto calls are sold on win rates.']} at={2} size={92} out={B(7.5)} />
          <div style={{ height: 24 }} />
          {f >= B(4) - 2 && <Line parts={['Nobody can', { em: 'check them.' }]} at={B(4)} size={92} out={B(7.5)} />}
        </>}
        {f >= B(8) && <>
          <Line parts={['Receipts puts every call', { em: 'on the record.' }]} at={B(8)} size={84} />
          <div style={{ display: 'flex', gap: 26, marginTop: 70 }}>
            <Pill n="01 · SEALED" t="On X Layer, before the move" at={B(10)} />
            <Pill n="02 · TIME-LOCKED" t="Opens at a drand round" at={B(11)} />
            <Pill n="03 · RULED" t="By a TapeOut chip" at={B(12)} />
          </div>
        </>}
      </AbsoluteFill>
    </Stage>
  );
};
