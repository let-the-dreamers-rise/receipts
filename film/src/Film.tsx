import React from 'react';
import { AbsoluteFill, Audio, interpolate, Sequence, staticFile } from 'remotion';
import { beatF, beatT, DURATION, EDIT_BEAT, FPS, SKIP_BEATS } from './beats';
import { SHOTS, SFX } from './timeline';
import VO from './vo.json';

// Music ducks under the voice; it drops out before the WIN and slams back on the edit.
const voF = (VO as [number, string, number, string][]).map(([b, , d]) => [beatF(b), beatF(b) + d] as const);
const duck = (f: number) => { let k = 1; for (const [a, b] of voF) { const x = interpolate(f, [a - 6, a, b, b + 10], [1, 0.42, 0.42, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }); k = Math.min(k, x); } return k; };

export const Film: React.FC<{ bgm: boolean }> = ({ bgm }) => {
  const editF = beatF(EDIT_BEAT);
  const srcB = Math.round(beatT(EDIT_BEAT + SKIP_BEATS) * FPS);
  const fadeOut = (f: number) => interpolate(f, [DURATION - 4 * FPS, DURATION - 6], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ background: '#07080b' }}>
      {SHOTS.map(({ a, b, C, props }, i) => (
        <Sequence key={i} from={beatF(a)} durationInFrames={beatF(b) - beatF(a)}><C b0={a} {...props} /></Sequence>
      ))}
      {bgm && <>
        <Sequence from={0} durationInFrames={editF + 2}><Audio src={staticFile('audio/bgm.mp3')} volume={(f) => 0.8 * duck(f) * interpolate(f, [beatF(150), beatF(151.5), editF - 1, editF + 2], [1, 0.06, 0.06, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} /></Sequence>
        <Sequence from={editF - 1}><Audio src={staticFile('audio/bgm.mp3')} startFrom={srcB - 1} volume={(f) => 0.8 * duck(f + editF - 1) * fadeOut(f + editF - 1) * interpolate(f, [0, 3], [0, 1], { extrapolateRight: 'clamp' })} /></Sequence>
      </>}
      {(VO as [number, string, number, string][]).map(([b, src], i) => (
        <Sequence key={'v' + i} from={beatF(b)}><Audio src={staticFile(src)} volume={1.0} /></Sequence>
      ))}
      {SFX.map(([beat, name, vol, offF], i) => (
        <Sequence key={'s' + i} from={beatF(beat) + (offF ?? 0)}><Audio src={staticFile(`sfx/${name}.mp3`)} volume={vol} /></Sequence>
      ))}
    </AbsoluteFill>
  );
};
