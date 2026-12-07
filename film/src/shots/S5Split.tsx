import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C, F } from '../theme';
import { Caption, prog, Stage, ease } from '../ui';
import { lb } from './S1Cold';
import { page } from '../tex';
import { Crop } from '../crop';
import { FACTS } from '../facts';

const Side: React.FC<{ at: number; label: string; sub: string; color: string; children: React.ReactNode; x: number }> = ({ at, label, sub, color, children, x }) => {
  const f = useCurrentFrame(); const p = prog(f, at, 20, ease);
  return (
    <div style={{ position: 'absolute', left: x, top: 70, width: 640, opacity: p, transform: `translateY(${(1 - p) * 50}px)` }}>
      <div style={{ fontFamily: F.mono, fontSize: 19, letterSpacing: '0.18em', color, display: 'flex', alignItems: 'center', gap: 12 }}><span style={{ width: 10, height: 10, borderRadius: 9, background: color, boxShadow: `0 0 14px ${color}` }} />{label}</div>
      <div style={{ fontFamily: F.sans, fontSize: 38, fontWeight: 600, color: C.fg, letterSpacing: '-0.02em', margin: '10px 0 26px' }}>{sub}</div>
      {children}
    </div>
  );
};

export const S5Split: React.FC<{ b0: number }> = ({ b0 }) => {
  const f = useCurrentFrame(); const B = lb(b0);
  const A = page('subscriber'), Z = page('stranger');
  const div = prog(f, B(5), 18);
  const refused = prog(f, B(12), 10);
  const push = 1 + 0.025 * prog(f, 0, B(32));
  return (
    <Stage glow={0.5}>
      <AbsoluteFill style={{ transform: `scale(${push})` }}>
        <Side at={0} x={170} color={C.win} label="A SUBSCRIBER" sub="Reads it the moment it's sealed.">
          <Crop src={A.src} pageH={A.h} box={A.box('receipt')} scale={1.22} style={{ boxShadow: '0 30px 80px rgba(0,0,0,.6)' }} />
        </Side>
        <div style={{ position: 'absolute', left: 959, top: 90, width: 2, height: 760 * div, background: `linear-gradient(${C.line2}, transparent)` }} />
        <Side at={B(2.5)} x={1110} color={C.seal} label="ANYONE ELSE" sub="Sees a lock until the round.">
          <Crop src={Z.src} pageH={Z.h} box={Z.box('receipt')} scale={1.22} style={{ boxShadow: '0 30px 80px rgba(0,0,0,.6)' }} />
          <div style={{ position: 'absolute', left: -30, top: 520, width: 700, opacity: refused, transform: `translateY(${(1 - refused) * 16}px) scale(${0.96 + 0.04 * refused})`, background: 'rgba(30,22,12,.95)', border: `1px solid rgba(255,181,71,.35)`, borderRadius: 16, padding: '20px 24px', boxShadow: '0 20px 60px rgba(0,0,0,.6)' }}>
            <div style={{ fontFamily: F.mono, fontSize: 17, color: C.seal, letterSpacing: '0.14em' }}>TRY TO OPEN IT EARLY</div>
            <div style={{ fontFamily: F.sans, fontSize: 25, color: C.fg, marginTop: 8, lineHeight: 1.35 }}>Refused. Round {FACTS.sealed.revealRound.toLocaleString('en-US')} isn't signed yet, so the key doesn't exist. Not with the caller, not with Receipts.</div>
          </div>
        </Side>
      </AbsoluteFill>
      <Caption parts={['Subscribers pay to read it first.', { em: 'Everyone else waits. Even us.' }]} at={B(18)} size={44} />
    </Stage>
  );
};
