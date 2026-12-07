import React from 'react';
import { AbsoluteFill, Easing, useCurrentFrame } from 'remotion';
import { C, F } from '../theme';
import { Caption, prog, Stage, ease } from '../ui';
import { lb } from './S1Cold';
import { Receipt } from '../receipt';
import { FACTS } from '../facts';

// rows of the subscriber receipt text, e.g. "target\n121.756 (+4.38%)"
const field = (k: string) => { const m = String(FACTS.subText ?? '').match(new RegExp(`${k}[^\\n]*\\n([^\\n]+)`)); return m ? m[1].trim() : '—'; };
const callLine = () => { const m = String(FACTS.subText ?? '').match(/(LONG|SHORT) [A-Z]+/); return m ? m[0] : 'LONG OKB'; };

export const S6Lock: React.FC<{ b0: number }> = ({ b0 }) => {
  const f = useCurrentFrame(); const B = lb(b0);
  const p = prog(f, B(1), B(12) - B(1), Easing.bezier(0.55, 0, 0.9, 0.6));
  const left = Math.round(3594 * (1 - p)), mm = String(Math.floor(left / 60)).padStart(2, '0'), ss = String(left % 60).padStart(2, '0');
  const done = f >= B(12), open = f >= B(13);
  const R0 = 250, circ = 2 * Math.PI * R0;
  const flash = done ? Math.exp(-(f - B(12)) / 6) : 0;
  return (
    <Stage glow={0.5 + flash}>
      <AbsoluteFill>
        <div style={{ position: 'absolute', left: 180, top: 150, width: 600, height: 600 }}>
          <svg width={600} height={600} viewBox="0 0 600 600">
            <circle cx={300} cy={300} r={R0} fill="none" stroke={C.line2} strokeWidth={3} />
            {Array.from({ length: 60 }, (_, i) => { const a = (i / 60) * Math.PI * 2; return <line key={i} x1={300 + Math.sin(a) * 272} y1={300 - Math.cos(a) * 272} x2={300 + Math.sin(a) * (i % 5 ? 282 : 292)} y2={300 - Math.cos(a) * (i % 5 ? 282 : 292)} stroke={C.faint} strokeWidth={i % 5 ? 1.5 : 3} />; })}
            <circle cx={300} cy={300} r={R0} fill="none" stroke={done ? C.win : C.seal} strokeWidth={8} strokeLinecap="round" strokeDasharray={`${circ * (done ? 1 : 1 - p)} ${circ}`} transform="rotate(-90 300 300)" style={{ filter: `drop-shadow(0 0 ${10 + 30 * flash}px ${done ? C.win : C.seal})` }} />
          </svg>
          <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
            <div style={{ fontFamily: F.mono, fontSize: 20, letterSpacing: '0.2em', color: done ? C.win : C.faint }}>{done ? 'ROUND SIGNED' : 'PUBLIC IN'}</div>
            <div style={{ fontFamily: F.mono, fontSize: 118, fontWeight: 600, color: done ? C.win : C.seal, letterSpacing: '-0.02em', marginTop: 6, fontVariantNumeric: 'tabular-nums' }}>{done ? '00:00' : `${mm}:${ss}`}</div>
            <div style={{ fontFamily: F.mono, fontSize: 22, color: C.muted, marginTop: 8 }}>drand round {FACTS.sealed.revealRound.toLocaleString('en-US')}</div>
          </div>
        </div>
        <div style={{ position: 'absolute', left: 1080, top: 120, transform: `scale(${open ? 1 + 0.03 * Math.exp(-(f - B(13)) / 5) : 1})` }}>
          <Receipt width={520} title="RECEIPTS" sub={`X LAYER · CALL #${String(FACTS.sealed.id).padStart(4, '0')}`} redact={!open}
            head={[['sealed', `block ${FACTS.sealed.block.toLocaleString('en-US')}`], ['public at', `round ${FACTS.sealed.revealRound.toLocaleString('en-US')}`]]}
            call={callLine()} rows={[['entry (tape)', field('entry'), 'r'], ['target', field('target'), 'r'], ['stop', field('stop'), 'r']]}
            foot={[['opened by', open ? 'drand signature' : 'nobody yet']]} stamp={open ? { text: 'OPEN', color: C.win, at: B(13) } : undefined} />
        </div>
      </AbsoluteFill>
      <Caption kicker="02 · Time-lock" parts={['At the round, drand signs.', { em: 'Now anyone can open it.' }]} at={B(1)} size={44} />
    </Stage>
  );
};
