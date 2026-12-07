import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C, F } from '../theme';
import { Line, prog, Stage, ease } from '../ui';
import { lb } from './S1Cold';

export const Mark: React.FC<{ size: number }> = ({ size }) => (
  <svg width={size} height={size} viewBox="0 0 32 32"><path d="M7 3h18v26l-3-2-3 2-3-2-3 2-3-2-3 2z" fill={C.paper} /><path d="M11 10h10M11 14h10M11 18h6" stroke={C.ink} strokeWidth="2" strokeLinecap="round" /><circle cx="22" cy="21" r="5" fill={C.seal} /><path d="M19.8 21.2l1.6 1.6 3-3.3" stroke="#1b1300" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
);

export const S2Title: React.FC<{ b0: number }> = ({ b0 }) => {
  const f = useCurrentFrame(); const B = lb(b0);
  const m = prog(f, 0, 16, ease);
  return (
    <Stage glow={0.9} glowY={45}>
      <AbsoluteFill style={{ transform: `scale(${1 + 0.03 * prog(f, 0, B(12))})`, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 34 }}>
          <div style={{ transform: `translateY(${(1 - m) * 40}px) rotate(${(1 - m) * -12}deg)`, opacity: m }}><Mark size={170} /></div>
          <Line parts={['Receipts']} at={3} size={210} weight={680} stagger={0} style={{ letterSpacing: '-0.055em' }} />
        </div>
        <div style={{ marginTop: 46, textAlign: 'center' }}>
          <Line parts={['Callers delete the calls that lost.']} at={B(4)} size={50} weight={500} color={C.muted} style={{ justifyContent: 'center' }} />
          <div style={{ height: 10 }} />
          <Line parts={['They', { em: "can't" }, 'delete a receipt.']} at={B(6)} size={50} weight={560} style={{ justifyContent: 'center' }} />
        </div>
      </AbsoluteFill>
    </Stage>
  );
};
