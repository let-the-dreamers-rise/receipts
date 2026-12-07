import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { C, F } from '../theme';
import { Line, prog, Stage, ease } from '../ui';
import { lb } from './S1Cold';
import { Mark } from './S2Title';
import { CTA } from '../cta';

export const S12Close: React.FC<{ b0: number }> = ({ b0 }) => {
  const f = useCurrentFrame(); const B = lb(b0);
  const slam = Math.exp(-f / 5);
  const m = prog(f, 0, 10, ease);
  const fade = interpolate(f, [B(12) + 18, B(12) + 58], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <Stage glow={0.8 + slam}>
      <AbsoluteFill style={{ opacity: fade, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', transform: `scale(${1 + 0.06 * slam})` }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 28, opacity: m }}>
          <Mark size={120} />
          <div style={{ fontFamily: F.sans, fontWeight: 680, fontSize: 150, letterSpacing: '-0.055em', color: C.fg }}>Receipts</div>
        </div>
        <div style={{ marginTop: 34 }}><Line parts={['Sealed on X Layer.', { em: 'Ruled by TapeOut.' }]} at={B(1)} size={54} weight={560} style={{ justifyContent: 'center' }} /></div>
        <div style={{ marginTop: 26, fontFamily: F.sans, fontSize: 34, color: C.muted, opacity: prog(f, B(2), 16) }}>For crypto callers, and the followers who pay them. 10% of every subscription.</div>
        <div style={{ marginTop: 50, display: 'flex', gap: 36, fontFamily: F.mono, fontSize: 21, letterSpacing: '0.14em', color: C.faint, opacity: prog(f, B(4), 16) }}>
          <span>X LAYER</span><span>·</span><span>TAPEOUT NAND CHIPS</span><span>·</span><span>DRAND QUICKNET</span><span>·</span><span>USDT</span>
        </div>
        <div style={{ marginTop: 56, display: 'flex', gap: 28, alignItems: 'center', fontFamily: F.mono, fontSize: 36, color: C.fg, opacity: prog(f, B(5), 16) }}><span>{CTA.url}</span><span style={{ color: C.faint }}>·</span><span style={{ color: C.seal }}>{CTA.bot}</span></div>
      </AbsoluteFill>
    </Stage>
  );
};
