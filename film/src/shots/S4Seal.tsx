import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { PageCam } from '../lib/PageCam';
import { C, F } from '../theme';
import { Caption, Cursor, prog, Scramble, ease } from '../ui';
import { lb } from './S1Cold';
import { page, center } from '../tex';
import { FACTS } from '../facts';

export const S4Seal: React.FC<{ b0: number }> = ({ b0 }) => {
  const f = useCurrentFrame(); const B = lb(b0);
  const P = page('post'), S = page('sealed');
  const [sx, sy] = center(P.box('seal')), card = P.box('card'), tg = P.box('target');
  const press = f >= B(18) ? Math.max(0, 1 - (f - B(18)) / 12) : 0;
  const cur = prog(f, B(12), B(16.5) - B(12), ease);
  const curX = interpolate(cur, [0, 1], [card[0] + card[2] * 0.7, sx + 10]), curY = interpolate(cur, [0, 1], [tg[1] + 120, sy + 6]);
  if (f < B(20)) {
    return (
      <AbsoluteFill>
        <PageCam src={P.src} pageH={P.h} keys={[
          { frame: 0, cx: 960, cy: 560, zoom: 0.9, rotX: 16 },
          { frame: B(4), cx: 960, cy: 620, zoom: 1.0, rotX: 0 },
          { frame: B(10), cx: card[0] + 430, cy: tg[1] - 40, zoom: 1.5, rotX: 0 },
          { frame: B(16), cx: sx + 300, cy: sy - 140, zoom: 1.5, rotX: 0 },
          { frame: B(20), cx: sx + 300, cy: sy - 140, zoom: 1.56, rotX: 0 },
        ]}>
          {f >= B(17.5) && <div style={{ position: 'absolute', left: P.box('seal')[0] - 6, top: P.box('seal')[1] - 6, width: P.box('seal')[2] + 12, height: P.box('seal')[3] + 12, borderRadius: 40, boxShadow: `0 0 ${40 * (1 - press) + 10}px rgba(255,181,71,${0.5 * (1 - press) + 0.2})` }} />}
          {f >= B(12) && <Cursor x={curX} y={curY} press={press} />}
        </PageCam>
        <Caption kicker="01 · Seal" parts={['The caller seals a call.', { em: 'Only its fingerprint goes public.' }]} at={B(2)} out={B(19)} />
      </AbsoluteFill>
    );
  }
  const rb = S.box('receipt'); const [rx, ry] = center(rb);
  const g = f - B(20);
  const card2 = prog(f, B(22), 16);
  return (
    <AbsoluteFill>
      <PageCam src={S.src} pageH={S.h} keys={[
        { frame: B(20), cx: rx + 330, cy: ry - 10, zoom: 1.55, rotY: -10 },
        { frame: B(32), cx: rx + 300, cy: ry + 20, zoom: 1.7, rotY: -4 },
      ]} />
      <AbsoluteFill style={{ opacity: card2, background: 'linear-gradient(to left, rgba(7,8,11,.94) 0%, rgba(7,8,11,.8) 36%, transparent 60%)' }} />
      <div style={{ position: 'absolute', right: 120, top: 250, width: 640, opacity: card2, transform: `translateX(${(1 - card2) * 40}px)`, background: 'rgba(12,14,18,.86)', border: `1px solid ${C.line2}`, borderRadius: 22, padding: '30px 34px', backdropFilter: 'blur(14px)', boxShadow: '0 30px 80px rgba(0,0,0,.5)' }}>
        <div style={{ fontFamily: F.mono, fontSize: 18, letterSpacing: '0.18em', color: C.seal }}>ON X LAYER · CALL #{FACTS.sealed.id}</div>
        <div style={{ fontFamily: F.mono, fontSize: 16, color: C.faint, marginTop: 22 }}>commitment = keccak256(caller, token, side, target, stop, window, salt)</div>
        <div style={{ marginTop: 10, fontSize: 25, color: C.fg, wordBreak: 'break-all', lineHeight: 1.35 }}><Scramble text={FACTS.sealed.commitment} at={B(23)} dur={B(26) - B(23)} style={{ fontSize: 25 }} /></div>
        <div style={{ display: 'flex', gap: 34, marginTop: 24, fontFamily: F.mono, fontSize: 21 }}>
          <div><div style={{ color: C.faint, fontSize: 15, letterSpacing: '0.14em' }}>BLOCK</div><div style={{ color: C.fg, marginTop: 6 }}>{FACTS.sealed.block.toLocaleString('en-US')}</div></div>
          <div><div style={{ color: C.faint, fontSize: 15, letterSpacing: '0.14em' }}>OPENS AT DRAND ROUND</div><div style={{ color: C.seal, marginTop: 6 }}>{FACTS.sealed.revealRound.toLocaleString('en-US')}</div></div>
        </div>
      </div>
      <Caption parts={['Sealed in block', `${FACTS.sealed.block.toLocaleString('en-US')},`, { em: 'before anyone could see it.' }]} at={B(26)} />
    </AbsoluteFill>
  );
};
