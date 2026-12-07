import React from 'react';
import { AbsoluteFill, Audio, interpolate, Sequence, staticFile } from 'remotion';
import { beatF, beatT, DURATION, EDIT_BEAT, FPS, SKIP_BEATS } from './beats';
import { SHOTS, SFX } from './timeline';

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
        <Sequence from={0} durationInFrames={editF + 2}><Audio src={staticFile('audio/bgm.mp3')} volume={(f) => 0.8 * interpolate(f, [editF - 12, editF - 8, editF - 1, editF + 2], [1, 0.3, 0.3, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} /></Sequence>
        <Sequence from={editF - 1}><Audio src={staticFile('audio/bgm.mp3')} startFrom={srcB - 1} volume={(f) => 0.8 * fadeOut(f + editF - 1) * interpolate(f, [0, 3], [0, 1], { extrapolateRight: 'clamp' })} /></Sequence>
      </>}
      {SFX.map(([beat, name, vol, offF], i) => (
        <Sequence key={'s' + i} from={beatF(beat) + (offF ?? 0)}><Audio src={staticFile(`sfx/${name}.mp3`)} volume={vol} /></Sequence>
      ))}
    </AbsoluteFill>
  );
};
