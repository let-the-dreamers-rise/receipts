import React from 'react';
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from 'remotion';
import { PageCam } from '../lib/PageCam';
import { C, F } from '../theme';
import { Caption, Cursor, prog, Stage, ease } from '../ui';
import { lb } from './S1Cold';
import { page, center } from '../tex';
import { FACTS, R, px } from '../facts';

const Bubble: React.FC<{ at: number; children: React.ReactNode }> = ({ at, children }) => {
  const f = useCurrentFrame(); const p = prog(f, at, 14, ease);
  return <div style={{ opacity: p, transform: `translateY(${(1 - p) * 30}px) scale(${0.97 + 0.03 * p})`, transformOrigin: 'left bottom', background: '#182533', borderRadius: '20px 20px 20px 6px', padding: '20px 24px', color: '#e9eef3', fontFamily: F.sans, fontSize: 24, lineHeight: 1.4, width: 640, marginBottom: 18, boxShadow: '0 10px 30px rgba(0,0,0,.35)' }}>{children}</div>;
};
const Pre: React.FC<{ children: React.ReactNode }> = ({ children }) => <pre style={{ fontFamily: F.mono, fontSize: 21, background: 'rgba(0,0,0,.25)', borderRadius: 10, padding: '12px 16px', margin: '12px 0', whiteSpace: 'pre' }}>{children}</pre>;
const Btn: React.FC<{ t: string }> = ({ t }) => <div style={{ marginTop: 10, textAlign: 'center', background: 'rgba(255,255,255,.08)', borderRadius: 10, padding: '10px 0', fontSize: 21, color: '#8cc8ff' }}>{t}</div>;

export const S10Biz: React.FC<{ b0: number }> = ({ b0 }) => {
  const f = useCurrentFrame(); const B = lb(b0);
  if (f < B(10)) {
    const S = page('subscribe'), D = page('subscribed'), m = S.box('modal'); const [mx, my] = center(m);
    const press = f >= B(6) ? Math.max(0, 1 - (f - B(6)) / 12) : 0, cur = prog(f, B(2), B(5.5) - B(2), ease);
    const x = m[0] + 70, y = m[1] + m[3] - 40;
    const sw = prog(f, B(7), 8);
    return (
      <AbsoluteFill>
        <PageCam src={S.src} pageH={S.h} keys={[{ frame: 0, cx: mx, cy: my, zoom: 1.4 }, { frame: B(10), cx: mx, cy: my, zoom: 1.75 }]}>
          <Img src={staticFile(D.src)} style={{ position: 'absolute', width: 1920, height: D.h, opacity: sw }} />
          {f >= B(2) && <Cursor x={x + 260 * (1 - cur)} y={y + 120 * (1 - cur)} press={press} />}
        </PageCam>
        <Caption kicker="05 · The business" parts={['Followers pay in USDT', { em: 'to read calls first.' }]} at={B(1)} out={B(9.5)} size={44} />
      </AbsoluteFill>
    );
  }
  if (f < B(20)) {
    const P = page('dashboard'), s = P.box('stats');
    const earn: [number, number, number, number] = [s[0] + s[2] * 0.75, s[1], s[2] * 0.25, s[3]];
    const hl = prog(f, B(13), 14);
    return (
      <AbsoluteFill>
        <PageCam src={P.src} pageH={P.h} keys={[{ frame: B(10), cx: 960, cy: s[1] + 40, zoom: 1.25, rotX: 10 }, { frame: B(14), cx: s[0] + s[2] * 0.55, cy: s[1] + 110, zoom: 1.42 }, { frame: B(20), cx: s[0] + s[2] * 0.56, cy: s[1] + 110, zoom: 1.48 }]}>
          <div style={{ position: 'absolute', left: earn[0] + 4, top: earn[1] - 4, width: earn[2] - 4, height: earn[3] + 8, borderRadius: 18, border: `2px solid ${C.seal}`, opacity: hl, boxShadow: `0 0 30px rgba(255,181,71,${0.35 * hl})` }} />
        </PageCam>
        <Caption parts={['90% goes straight to the caller,', { em: 'in the same transaction.' }]} at={B(11)} out={B(19.5)} size={44} />
      </AbsoluteFill>
    );
  }
  const c = FACTS.ruled, t = FACTS.tokens[c.token], d = t.decimals, who = FACTS.callers[c.caller.toLowerCase()]?.handle ?? '@caller';
  return (
    <Stage glow={0.4} glowX={30}>
      <AbsoluteFill>
        <div style={{ position: 'absolute', left: 1000, top: 110, width: 720, height: 860, borderRadius: 34, background: '#0e1621', border: `1px solid ${C.line2}`, overflow: 'hidden', boxShadow: '0 40px 120px rgba(0,0,0,.6)', opacity: prog(f, B(20), 12), transform: `translateY(${(1 - prog(f, B(20), 18, ease)) * 50}px)` }}>
          <div style={{ height: 96, background: '#17212b', display: 'flex', alignItems: 'center', gap: 18, padding: '0 28px' }}>
            <div style={{ width: 54, height: 54, borderRadius: 99, background: '#5a3fd0', display: 'grid', placeItems: 'center', color: '#fff', fontFamily: F.sans, fontWeight: 700 }}>{who.replace('@', '').slice(0, 2).toUpperCase()}</div>
            <div><div style={{ color: '#fff', fontFamily: F.sans, fontWeight: 650, fontSize: 25 }}>{who} · calls</div><div style={{ color: '#7f91a4', fontFamily: F.sans, fontSize: 19 }}>channel</div></div>
          </div>
          <div style={{ padding: '30px 28px', display: 'flex', flexDirection: 'column' }}>
            <Bubble at={B(21)}>🔒 <b>{who}</b> sealed call <b>#{c.id}</b> on X Layer<Pre>{'token   ▮▮▮▮▮\nside    ▮▮▮▮▮\ntarget  ▮▮▮▮▮\nstop    ▮▮▮▮▮'}</Pre>Locked until drand round {Number(c.revealRound).toLocaleString('en-US')}. Nobody can open it before then.<Btn t="Read it now (subscribers)" /></Bubble>
            <Bubble at={B(25)}>🧾 <b style={{ color: '#4be39a' }}>WON {R(c.points)}</b> · call #{c.id} by <b>{who}</b><Pre>{`${c.long ? 'LONG' : 'SHORT'} ${t.symbol}\nentry   ${px(c.entry, d)}\ntarget  ${px(c.target, d)}\nstop    ${px(c.stop, d)}`}</Pre>Ruled by a public TapeOut chip.<Btn t="Re-run the ruling" /></Bubble>
          </div>
        </div>
        <div style={{ position: 'absolute', left: 160, top: 330, width: 760 }}>
          <div style={{ fontFamily: F.mono, fontSize: 19, letterSpacing: '0.18em', color: C.seal, opacity: prog(f, B(20), 12) }}>TELEGRAM BOT</div>
          <div style={{ fontFamily: F.sans, fontSize: 64, fontWeight: 620, letterSpacing: '-0.035em', color: C.fg, lineHeight: 1.06, marginTop: 18, opacity: prog(f, B(20.5), 14), transform: `translateY(${(1 - prog(f, B(20.5), 14, ease)) * 24}px)` }}>The record follows the caller <span style={{ fontFamily: F.serif, fontStyle: 'italic', fontWeight: 400, color: C.seal }}>to their channel.</span></div>
          <div style={{ fontFamily: F.sans, fontSize: 28, color: C.muted, marginTop: 26, lineHeight: 1.4, opacity: prog(f, B(22), 14) }}>A lock card when the call is sealed. The receipt when the chip rules it. Wins and losses.</div>
        </div>
      </AbsoluteFill>
    </Stage>
  );
};
