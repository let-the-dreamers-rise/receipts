import React from 'react';
import { Img, staticFile } from 'remotion';
/** A region of a 2x page texture (CSS px box), drawn at `scale` CSS->screen. */
export const Crop: React.FC<{ src: string; pageW?: number; pageH: number; box: [number, number, number, number]; scale?: number; radius?: number; style?: React.CSSProperties }> = ({ src, pageW = 1920, pageH, box, scale = 1, radius = 0, style }) => {
  const [x, y, w, h] = box;
  return (
    <div style={{ width: w * scale, height: h * scale, overflow: 'hidden', position: 'relative', borderRadius: radius, ...style }}>
      <Img src={staticFile(src)} style={{ position: 'absolute', left: -x * scale, top: -y * scale, width: pageW * scale, height: pageH * scale }} />
    </div>
  );
};
