import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { PageCam } from '../lib/PageCam';
import { C } from '../theme';
import { Caption, prog } from '../ui';
import { lb } from './S1Cold';
import { page, center } from '../tex';
import { FACTS, R } from '../facts';

export const S8Ruled: React.FC<{ b0: number }> = ({ b0 }) => {
  const f = useCurrentFrame(); const B = lb(b0);
  const P = page('ruled'); const rb = P.box('receipt'), co = P.box('chipout'); const [rx, ry] = center(rb); const [ox, oy] = center(co);
  const box = prog(f, B(9), 18);
  return (
    <AbsoluteFill>
      <PageCam src={P.src} pageH={P.h} keys={[
        { frame: 0, cx: rx + 120, cy: ry - 40, zoom: 1.75, rotY: 8 },
        { frame: B(6), cx: rx + 160, cy: ry, zoom: 1.65, rotY: 3 },
        { frame: B(10), cx: ox + 40, cy: oy - 20, zoom: 1.75, rotY: 0 },
        { frame: B(24), cx: ox + 20, cy: oy - 10, zoom: 1.85, rotY: 0 },
      ]}>
        {co[2] > 0 && <div style={{ position: 'absolute', left: co[0] - 14, top: co[1] - 12, width: (co[2] + 28) * box, height: co[3] + 24, border: `2px solid ${C.seal}`, borderRadius: 12, boxShadow: `0 0 30px rgba(255,181,71,${0.35 * box})`, opacity: box }} />}
      </PageCam>
      <Caption kicker={`Call #${String(FACTS.ruled.id).padStart(4, '0')}`} parts={FACTS.ruled.state === 'won' ? ['The tape touched the target first.', { em: `Won, ${R(FACTS.ruled.points)}.` }] : ['The tape touched the stop first.', { em: 'Lost, −1.00R. It stays.' }]} at={4} out={B(9)} />
      <Caption kicker="Proof" parts={['The receipt links every gate.', { em: 'Anyone can re-run it.' }]} at={B(10)} />
    </AbsoluteFill>
  );
};
