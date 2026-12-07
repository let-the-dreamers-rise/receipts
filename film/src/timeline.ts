import React from 'react';
import { S1Cold } from './shots/S1Cold';
import { S2Title } from './shots/S2Title';
import { S4Seal } from './shots/S4Seal';
import { S5Split } from './shots/S5Split';
import { S6Lock } from './shots/S6Lock';
import { S7Chip } from './shots/S7Chip';
import { S8Ruled } from './shots/S8Ruled';
import { S9Board } from './shots/S9Board';
import { S10Biz } from './shots/S10Biz';
import { S11Tape } from './shots/S11Tape';
import { S12Close } from './shots/S12Close';
import { END_BEAT } from './beats';
type Shot = { a: number; b: number; C: React.FC<any>; props?: Record<string, unknown> };
export const SHOTS: Shot[] = [
  { a: 0, b: 36, C: S1Cold },
  { a: 36, b: 48, C: S2Title },
  { a: 48, b: 80, C: S4Seal },
  { a: 80, b: 112, C: S5Split },
  { a: 112, b: 128, C: S6Lock },
  { a: 128, b: 168, C: S7Chip },
  { a: 168, b: 192, C: S8Ruled },
  { a: 192, b: 224, C: S9Board },
  { a: 224, b: 256, C: S10Biz },
  { a: 256, b: 264, C: S11Tape },
  { a: 264, b: END_BEAT + 11, C: S12Close },
];
// [film beat, sfx name, volume, frame offset]
export const SFX: [number, string, number, number?][] = [
  [16, 'paper-crumple-quick', 0.5],
  [22, 'paper-slide', 0.55],
  [32, 'impact-cine-big', 0.5, -1],
  [32, 'typewriter-hit-hard', 0.6, -1],
  [36, 'whoosh-fast', 0.35, -6],
  [48, 'transition-tech-slide', 0.35, -4],
  [66, 'switch-click-quick', 0.6],
  [68, 'lock-digital', 0.55],
  [80, 'whoosh-fast', 0.3, -6],
  [92, 'gear-lock-metallic', 0.5],
  [112, 'clock-tick-single', 0.45], [114, 'clock-tick-single', 0.4], [116, 'clock-tick-single', 0.4], [118, 'clock-tick-single', 0.35], [120, 'clock-tick-single', 0.35], [122, 'clock-tick-single', 0.3],
  [124, 'shimmer-sparkle-sweep', 0.35],
  [125, 'paper-slice-quick', 0.55],
  [136, 'data-scan', 0.35],
  [157.9, 'riser-cine', 0.5],
  [160, 'impact-cine-big', 0.9, -1],
  [168, 'transition-tech-slide', 0.3, -4],
  [192, 'whoosh-fast', 0.3, -6],
  [202, 'air-woosh-quick', 0.3, -4],
  [212, 'air-woosh-quick', 0.3, -4],
  [230, 'switch-click-quick', 0.6],
  [234, 'transition-tech-slide', 0.3, -4],
  [244, 'whoosh-fast', 0.3, -6],
  [245, 'glass-plate-slide', 0.4],
  [249, 'glass-plate-slide', 0.4],
  [256, 'air-woosh-quick', 0.3, -4],
  [264, 'impact-deep-whoosh', 0.65, -2],
];
