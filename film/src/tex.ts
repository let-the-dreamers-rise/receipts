import layout from '../public/tex/layout.json';
type L = { w: number; h: number; boxes: Record<string, [number, number, number, number]> };
const Lx = layout as unknown as Record<string, L>;
export const page = (n: string) => ({ src: `tex/${n}.png`, h: Lx[n].h, box: (k: string) => Lx[n].boxes[k] ?? [0, 0, 0, 0] as [number, number, number, number] });
export const center = (b: [number, number, number, number]) => [b[0] + b[2] / 2, b[1] + b[3] / 2] as const;
