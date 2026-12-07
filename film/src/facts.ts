import facts from '../public/tex/facts.json';
export const FACTS = facts as any;
export const R = (p: number) => `${p >= 0 ? '+' : ''}${(p / 64).toFixed(2)}R`;
export const px = (u: number, d: number) => (u / 10 ** d).toLocaleString('en-US', { minimumFractionDigits: Math.min(d, 2), maximumFractionDigits: d });
