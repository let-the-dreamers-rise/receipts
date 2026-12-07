import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { beatF } from '../beats';
import { C, F } from '../theme';
import { Line, prog, Stage, ease } from '../ui';
import { Receipt } from '../receipt';

// Local beat -> local frame, for a shot that starts at film beat b0.
export const lb = (b0: number) => (n: number) => beatF(b0 + n) - beatF(b0);

// deterministic price path: drifts up, then breaks down through the stop
const price = (t: number) => {
  const up = 108.9 + 1.3 * Math.sin(t * 3.1) * (1 - t) + 2.2 * t * (1 - t) * 4 * 0.5;
  const crash = t > 0.62 ? -Math.pow((t - 0.62) / 0.38, 1.6) * 10.5 : 0;
  return up + crash + 0.35 * Math.sin(t * 41) + 0.2 * Math.sin(t * 97);
};
const STOP = 101, TARGET = 120;

export const S1Cold: React.FC<{ b0: number }> = ({ b0 }) => {
  const f = useCurrentFrame();
  const B = lb(b0);
  // chart
  const chartP = interpolate(f, [B(1), B(15)], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const W = 760, H = 300, x0 = 0, yOf = (p: number) => H - ((p - 96) / (122 - 96)) * H;
  const N = 160, pts: string[] = [];
  for (let i = 0; i <= N * chartP; i++) { const t = i / N; pts.push(`${x0 + t * W},${yOf(price(t))}`); }
  const last = price(chartP), broke = last <= STOP;
  // post card: in, then deleted at beat 16
  const postIn = prog(f, B(0.5), 18);
  const del = prog(f, B(16), 10);
  // receipt prints from beat 22, stamp at beat 32
  const recIn = prog(f, B(22), B(30) - B(22), ease);
  const slam = f >= B(32) ? Math.exp(-(f - B(32)) / 4) : 0;
  const camZ = 1 + 0.035 * prog(f, 0, B(32)) + slam * 0.03;
  const shake = slam * 6 * Math.sin(f * 2.1);
  return (
    <Stage glow={0.6 + slam} glowX={60} glowY={40}>
      <AbsoluteFill style={{ transform: `scale(${camZ}) translate(${shake}px, ${shake * 0.6}px)` }}>
        <div style={{ position: 'absolute', left: 150, top: 70, opacity: 1 - prog(f, B(15), 10) }}><Line parts={['Crypto calls are sold on win rates.', { em: 'Nobody can check them.' }]} at={B(1)} size={52} weight={560} /></div>
        {/* left column: the post and the chart */}
        <div style={{ position: 'absolute', left: 150 + 430 * (1 - prog(f, B(19), B(24) - B(19), ease)), top: 170, width: 760 }}>
          <div style={{ fontFamily: F.mono, fontSize: 18, letterSpacing: '0.2em', color: C.faint, marginBottom: 18, opacity: postIn }}>A POST</div>
          <div style={{ position: 'relative', height: 230, opacity: postIn, transform: `translateY(${(1 - postIn) * 30}px)` }}>
            <div style={{ position: 'absolute', inset: 0, borderRadius: 22, background: 'rgba(255,255,255,.045)', border: `1px solid ${C.line2}`, padding: '28px 32px', opacity: 1 - del, filter: `blur(${del * 10}px)`, transform: `scale(${1 - del * 0.04})` }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                <div style={{ width: 54, height: 54, borderRadius: 99, background: '#6d4bd8', display: 'grid', placeItems: 'center', fontFamily: F.sans, fontWeight: 700, color: '#fff', fontSize: 20 }}>MS</div>
                <div style={{ fontFamily: F.sans, color: C.fg, fontSize: 25, fontWeight: 650 }}>@moon_signals <span style={{ color: C.faint, fontWeight: 400 }}>· 2h</span></div>
              </div>
              <div style={{ fontFamily: F.sans, color: C.fg, fontSize: 31, lineHeight: 1.3, marginTop: 18, letterSpacing: '-0.01em' }}>Long $OKB here. Target 120. Easiest trade of the month.</div>
              <div style={{ fontFamily: F.mono, color: C.faint, fontSize: 18, marginTop: 16 }}>2.4K likes · 611 reposts</div>
            </div>
            <div style={{ position: 'absolute', inset: 0, borderRadius: 22, border: `1px dashed ${C.line2}`, display: 'grid', placeItems: 'center', opacity: del, fontFamily: F.sans, fontSize: 28, color: C.faint }}>This post has been deleted.</div>
          </div>
          <div style={{ marginTop: 56, position: 'relative', height: H + 40, opacity: prog(f, B(1), 12) }}>
            <div style={{ fontFamily: F.mono, fontSize: 22, color: broke ? C.loss : C.fg, marginBottom: 10 }}>OKB {last.toFixed(2)} {broke ? '▼ stop hit' : ''}</div>
            <svg width={W + 80} height={H} style={{ overflow: 'visible' }}>
              {[[TARGET, 'target 120.00', C.win], [STOP, 'stop 101.00', C.loss]].map(([p, l, c]) => (
                <g key={l as string}><line x1={0} x2={W} y1={yOf(p as number)} y2={yOf(p as number)} stroke={c as string} strokeOpacity={0.5} strokeDasharray="6 8" strokeWidth={2} /><text x={W + 12} y={yOf(p as number) + 6} fill={c as string} fontFamily={F.mono} fontSize={17}>{l}</text></g>
              ))}
              <polyline points={pts.join(' ')} fill="none" stroke={broke ? C.loss : C.seal} strokeWidth={3.5} strokeLinejoin="round" />
              {pts.length > 0 && <circle cx={chartP * W} cy={yOf(last)} r={7} fill={broke ? C.loss : C.seal} />}
            </svg>
          </div>
        </div>
        {/* right: the receipt */}
        <div style={{ position: 'absolute', left: 1130, top: 120 + (1 - recIn) * 40, opacity: Math.min(1, recIn * 3) }}>
          <div style={{ fontFamily: F.mono, fontSize: 18, letterSpacing: '0.2em', color: C.faint, marginBottom: 18 }}>A RECEIPT</div>
          <Receipt width={560} print={recIn} title="RECEIPTS" sub="X LAYER · CALL #0412"
            head={[['caller', '@moon_signals'], ['sealed', 'block 4,812,330']]} call="LONG OKB"
            rows={[['entry (tape)', '108.95'], ['target', '120.00'], ['stop', '101.00']]}
            foot={[['ruled by', 'TapeOut chip'], ['score', '−1.00R', C.loss]]}
            stamp={{ text: 'LOST', color: C.loss, at: B(32) }} />
        </div>
        <div style={{ position: 'absolute', left: 150 + 430 * (1 - prog(f, B(19), B(24) - B(19), ease)), top: 900 }}>
          <Line parts={['Price fell. The post is gone.']} at={B(18)} size={54} weight={540} color={C.muted} out={B(31)} />
        </div>
        <div style={{ position: 'absolute', left: 150, top: 900 }}>
          {f >= B(32) && <Line parts={['Same call.', { em: 'Still here. Still counted.' }]} at={B(32) + 4} size={60} />}
        </div>
      </AbsoluteFill>
    </Stage>
  );
};
