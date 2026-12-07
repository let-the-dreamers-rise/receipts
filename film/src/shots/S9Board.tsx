import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { PageCam } from '../lib/PageCam';
import { C } from '../theme';
import { Caption, prog } from '../ui';
import { lb } from './S1Cold';
import { page, center } from '../tex';

export const S9Board: React.FC<{ b0: number }> = ({ b0 }) => {
  const f = useCurrentFrame(); const B = lb(b0);
  if (f < B(10)) {
    const P = page('home'), bd = P.box('board'); const [bx, by] = center(bd);
    const rows = 4, rh = (bd[3] - 46) / Math.max(rows, 1);
    const hi = Math.min(rows - 1, Math.floor(prog(f, B(3), B(9) - B(3), (x) => x) * rows));
    return (
      <AbsoluteFill>
        <PageCam src={P.src} pageH={P.h} keys={[{ frame: 0, cx: bx, cy: by - 60, zoom: 1.2, rotX: 14 }, { frame: B(4), cx: bx, cy: by - 40, zoom: 1.32, rotX: 0 }, { frame: B(10), cx: bx, cy: by - 30, zoom: 1.4, rotX: 0 }]}>
          {f >= B(3) && <div style={{ position: 'absolute', left: bd[0] + 4, top: bd[1] + 46 + hi * rh, width: bd[2] - 8, height: rh, borderRadius: 10, background: 'rgba(255,181,71,.06)', boxShadow: `inset 3px 0 0 ${C.seal}` }} />}
        </PageCam>
        <Caption kicker="04 · The record" parts={['Every caller ranked', { em: 'by what their calls actually did.' }]} at={B(1)} out={B(9.5)} size={44} />
      </AbsoluteFill>
    );
  }
  if (f < B(20)) {
    const P = page('caller'), ch = P.box('chart'); const [cx, cy] = center(ch);
    const wipe = prog(f, B(11), B(17) - B(11), (x) => x);
    return (
      <AbsoluteFill>
        <PageCam src={P.src} pageH={P.h} keys={[{ frame: B(10), cx: 960, cy: 300, zoom: 1.25 }, { frame: B(14), cx, cy: cy - 80, zoom: 1.3 }, { frame: B(20), cx, cy: cy - 60, zoom: 1.36 }]}>
          <div style={{ position: 'absolute', left: ch[0] + 8 + (ch[2] - 16) * wipe, top: ch[1] + 8, width: (ch[2] - 16) * (1 - wipe), height: ch[3] - 16, background: '#0c0d11' }} />
        </PageCam>
        <Caption parts={['A win earns its reward-to-risk.', { em: 'A loss costs 1R.' }]} at={B(11)} out={B(19.5)} size={44} />
      </AbsoluteFill>
    );
  }
  const P = page('explore'), fd = P.box('feed');
  return (
    <AbsoluteFill>
      <PageCam src={P.src} pageH={P.h} keys={[{ frame: B(20), cx: 960, cy: 420, zoom: 1.05, rotX: 10 }, { frame: B(32), cx: 960, cy: fd[1] + 300, zoom: 1.15, rotX: 0 }]} />
      <Caption parts={['Search every call.', { em: 'By caller, token, side or result.' }]} at={B(21)} size={44} />
    </AbsoluteFill>
  );
};
