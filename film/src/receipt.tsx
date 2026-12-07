import React from 'react';
import { interpolate, useCurrentFrame } from 'remotion';
import { C, F } from './theme';
import { prog } from './ui';

export type Row = [string, string, string?];
/** The paper receipt from the app, drawn at film scale. `print` 0..1 reveals it from the top like a printer feed. */
export const Receipt: React.FC<{ title: string; sub: string; head: Row[]; call: string; rows: Row[]; foot: Row[]; note?: string; stamp?: { text: string; color: string; at: number }; print?: number; width?: number; redact?: boolean }> = ({ title, sub, head, call, rows, foot, note, stamp, print = 1, width = 560, redact }) => {
  const f = useCurrentFrame();
  const s = width / 560;
  const rowEl = (r: Row, i: number) => (
    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 21 * s, lineHeight: 1.75 }}>
      <span style={{ color: '#6d675c' }}>{r[0]}</span>
      {redact && r[2] === 'r' ? <span style={{ background: C.ink, width: 90 * s, height: 22 * s, marginTop: 6 * s }} /> : <span style={{ color: r[2] && r[2] !== 'r' ? r[2] : C.ink, fontWeight: r[2] && r[2] !== 'r' ? 700 : 500 }}>{r[1]}</span>}
    </div>
  );
  const dash = <div style={{ borderTop: `${2 * s}px dashed #c9c2b3`, margin: `${16 * s}px 0` }} />;
  let stampEl = null;
  if (stamp) {
    const p = interpolate(f, [stamp.at - 1, stamp.at + 5], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const sc = interpolate(p, [0, 0.6, 1], [2.6, 0.92, 1]);
    stampEl = f >= stamp.at - 1 && (
      <div style={{ position: 'absolute', right: 26 * s, top: 34 * s, transform: `rotate(-12deg) scale(${sc})`, opacity: Math.min(1, p * 2), border: `${5 * s}px solid ${stamp.color}`, color: stamp.color, fontFamily: F.mono, fontWeight: 800, fontSize: 40 * s, letterSpacing: '0.08em', padding: `${4 * s}px ${16 * s}px`, borderRadius: 8 * s, mixBlendMode: 'multiply' }}>{stamp.text}</div>
    );
  }
  return (
    <div style={{ width, position: 'relative', clipPath: `inset(0 0 ${(1 - print) * 100}% 0)` }}>
      <div style={{ background: C.paper, color: C.ink, fontFamily: F.mono, padding: `${34 * s}px ${38 * s}px ${30 * s}px`, boxShadow: '0 40px 90px rgba(0,0,0,.55), 0 2px 0 rgba(255,255,255,.4) inset', position: 'relative' }}>
        <div style={{ textAlign: 'center', fontWeight: 800, fontSize: 26 * s, letterSpacing: '0.32em' }}>{title}</div>
        <div style={{ textAlign: 'center', fontSize: 16 * s, letterSpacing: '0.16em', color: '#6d675c', marginTop: 6 * s }}>{sub}</div>
        {dash}{head.map(rowEl)}{dash}
        <div style={{ textAlign: 'center', fontWeight: 800, fontSize: 38 * s, letterSpacing: '0.04em', margin: `${4 * s}px 0 ${10 * s}px` }}>{redact ? <span style={{ background: C.ink, display: 'inline-block', width: 200 * s, height: 36 * s }} /> : call}</div>
        {rows.map(rowEl)}
        {note && !redact && <div style={{ textAlign: 'center', fontStyle: 'italic', fontSize: 19 * s, color: '#4a453d', margin: `${12 * s}px 0 0` }}>“{note}”</div>}
        {dash}{foot.map(rowEl)}
        <div style={{ marginTop: 18 * s, height: 50 * s, background: `repeating-linear-gradient(90deg, ${C.ink} 0 ${2 * s}px, transparent ${2 * s}px ${5 * s}px, ${C.ink} ${5 * s}px ${8 * s}px, transparent ${8 * s}px ${9 * s}px)` }} />
        {stampEl}
      </div>
      <div style={{ height: 14 * s, background: `radial-gradient(circle at ${7 * s}px 0, transparent ${7 * s}px, ${C.paper} ${7.5 * s}px) 0 0/${14 * s}px ${14 * s}px repeat-x` }} />
    </div>
  );
};
