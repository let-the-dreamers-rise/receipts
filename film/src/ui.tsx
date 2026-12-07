import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { C, F } from './theme';

export const ease = Easing.bezier(0.2, 0.8, 0.2, 1);
export const easeIO = Easing.bezier(0.65, 0, 0.35, 1);
export const prog = (f: number, start: number, dur: number, e = ease) =>
  interpolate(f, [start, start + dur], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: e });

/** Dark stage with a soft amber key light, film grain and vignette. */
export const Stage: React.FC<{ glow?: number; glowX?: number; glowY?: number; children?: React.ReactNode }> = ({ glow = 0.5, glowX = 50, glowY = 30, children }) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: C.bg, overflow: 'hidden' }}>
      <AbsoluteFill style={{ background: `radial-gradient(60% 55% at ${glowX}% ${glowY}%, rgba(255,181,71,${0.11 * glow}), transparent 70%)` }} />
      {children}
      <Grain seed={f % 4} />
      <AbsoluteFill style={{ background: 'radial-gradient(120% 90% at 50% 50%, transparent 55%, rgba(0,0,0,.55) 100%)', pointerEvents: 'none' }} />
    </AbsoluteFill>
  );
};

export const Grain: React.FC<{ seed: number; opacity?: number }> = ({ seed, opacity = 0.06 }) => (
  <AbsoluteFill style={{ opacity, mixBlendMode: 'overlay', pointerEvents: 'none' }}>
    <svg width="1920" height="1080"><filter id={`g${seed}`}><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed={seed} stitchTiles="stitch" /></filter><rect width="1920" height="1080" filter={`url(#g${seed})`} /></svg>
  </AbsoluteFill>
);

/** Words rise and unblur one by one. `parts` may mix strings and {em:string} for the serif italic accent. */
export const Line: React.FC<{ parts: (string | { em: string; color?: string })[]; at: number; size?: number; weight?: number; color?: string; stagger?: number; style?: React.CSSProperties; out?: number }> = ({ parts, at, size = 64, weight = 600, color = C.fg, stagger = 2.2, style, out }) => {
  const f = useCurrentFrame();
  const words: { w: string; em?: boolean; c?: string }[] = [];
  parts.forEach((p) => typeof p === 'string' ? p.split(' ').filter(Boolean).forEach((w) => words.push({ w })) : p.em.split(' ').forEach((w) => words.push({ w, em: true, c: p.color })));
  const o = out === undefined ? 1 : 1 - prog(f, out, 8);
  return (
    <div style={{ fontFamily: F.sans, fontSize: size, fontWeight: weight, color, letterSpacing: '-0.035em', lineHeight: 1.04, display: 'flex', flexWrap: 'wrap', columnGap: size * 0.24, opacity: o, ...style }}>
      {words.map((w, i) => {
        const p = prog(f, at + i * stagger, 14);
        return (
          <span key={i} style={{ display: 'inline-block', transform: `translateY(${(1 - p) * size * 0.45}px)`, opacity: p, filter: `blur(${(1 - p) * 8}px)`, fontFamily: w.em ? F.serif : undefined, fontStyle: w.em ? 'italic' : undefined, fontWeight: w.em ? 400 : undefined, letterSpacing: w.em ? '-0.01em' : undefined, color: w.c ?? (w.em ? C.seal : undefined) }}>{w.w}</span>
        );
      })}
    </div>
  );
};

export const Kicker: React.FC<{ text: string; at: number; color?: string; style?: React.CSSProperties }> = ({ text, at, color = C.seal, style }) => {
  const f = useCurrentFrame();
  const p = prog(f, at, 16);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, fontFamily: F.mono, fontSize: 20, letterSpacing: '0.18em', textTransform: 'uppercase', color, opacity: p, ...style }}>
      <span style={{ width: 36 * p, height: 1.5, background: color, display: 'inline-block' }} />{text}
    </div>
  );
};

/** Lower-third caption: kicker + one sentence, bottom-left, on a soft scrim. */
export const Caption: React.FC<{ kicker?: string; parts: (string | { em: string; color?: string })[]; at: number; out?: number; size?: number; width?: number }> = ({ kicker, parts, at, out, size = 60, width = 1500 }) => {
  size = Math.max(size, 58);
  const f = useCurrentFrame();
  const o = out === undefined ? 1 : 1 - prog(f, out, 8);
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', opacity: o }}>
      <AbsoluteFill style={{ background: 'linear-gradient(to top, rgba(7,8,11,.99) 0%, rgba(7,8,11,.96) 26%, rgba(7,8,11,.7) 38%, transparent 52%)' }} />
      <div style={{ position: 'absolute', left: 120, bottom: 96, width }}>
        {kicker && <Kicker text={kicker} at={at} style={{ marginBottom: 22 }} />}
        <Line parts={parts} at={at + 4} size={size} weight={560} />
      </div>
    </AbsoluteFill>
  );
};

export const Cursor: React.FC<{ x: number; y: number; press?: number }> = ({ x, y, press = 0 }) => (
  <div style={{ position: 'absolute', left: x, top: y, transform: `scale(${1 - press * 0.15})`, transformOrigin: '0 0', filter: 'drop-shadow(0 6px 14px rgba(0,0,0,.5))' }}>
    <svg width="34" height="40" viewBox="0 0 17 20"><path d="M1 1 L1 16 L5 12.5 L8 19 L10.6 17.8 L7.7 11.5 L13 11.5 Z" fill="#fff" stroke="#111" strokeWidth="1.2" strokeLinejoin="round" /></svg>
    {press > 0 && <div style={{ position: 'absolute', left: -22 + 2, top: -22 + 2, width: 44, height: 44, borderRadius: 99, border: `2px solid ${C.seal}`, opacity: 1 - press, transform: `scale(${0.4 + press * 1.4})` }} />}
  </div>
);

/** Deterministic scramble that resolves left to right into `text`. */
export const Scramble: React.FC<{ text: string; at: number; dur?: number; style?: React.CSSProperties }> = ({ text, at, dur = 24, style }) => {
  const f = useCurrentFrame();
  const glyphs = '0123456789abcdef';
  const k = prog(f, at, dur, Easing.linear);
  const out = text.split('').map((ch, i) => {
    if (ch === ' ' || ch === '·' || ch === '…' || ch === 'x' && i === 1) return ch;
    const settle = i / text.length;
    if (k >= settle) return ch;
    if (f < at) return ' ';
    return glyphs[(i * 7 + f * 3) % glyphs.length];
  }).join('');
  return <span style={{ fontFamily: F.mono, whiteSpace: 'pre-wrap', wordBreak: 'break-all', ...style }}>{out}</span>;
};
