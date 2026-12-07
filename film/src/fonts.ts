import { staticFile } from 'remotion';
const faces: [string, string, string, string][] = [
  ['Inter Tight', 'fonts/inter-tight.woff2', '100 900', 'normal'],
  ['Instrument Serif', 'fonts/instrument-serif.woff2', '400', 'normal'],
  ['Instrument Serif', 'fonts/instrument-serif-italic.woff2', '400', 'italic'],
  ['JetBrains Mono', 'fonts/jetbrains-mono.woff2', '100 800', 'normal'],
];
let started = false;
export const loadFonts = () => {
  if (started || typeof document === 'undefined') return;
  started = true;
  const css = faces.map(([fam, src, w, st]) => `@font-face{font-family:"${fam}";src:url("${staticFile(src)}") format("woff2");font-weight:${w};font-style:${st};font-display:block;}`).join('\n');
  const el = document.createElement('style'); el.textContent = css; document.head.appendChild(el);
  // Fonts are local files with font-display:block, so no render hold is needed.
  void Promise.all([document.fonts.load('600 40px "Inter Tight"'), document.fonts.load('400 40px "Instrument Serif"'), document.fonts.load('italic 400 40px "Instrument Serif"'), document.fonts.load('400 40px "JetBrains Mono"')]).catch(() => {});
};
