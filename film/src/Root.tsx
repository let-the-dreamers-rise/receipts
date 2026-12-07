import React from 'react';
import { Composition } from 'remotion';
import { Film } from './Film';
import { DURATION, FPS } from './beats';
import { loadFonts } from './fonts';
loadFonts();
export const Root: React.FC = () => (
  <Composition id="Receipts" component={Film} durationInFrames={DURATION} fps={FPS} width={1920} height={1080} defaultProps={{ bgm: true }} />
);
