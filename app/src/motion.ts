// Small motion layer: reveal on scroll, pointer-follow light on cards, count-up numbers. Everything is skipped
// for people who ask for reduced motion, and nothing here is needed for the page to work.
import { useEffect, useRef, useState } from "preact/hooks";

export const calm = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

let io: IntersectionObserver | null = null;
function observe(root: ParentNode) {
  const els = root.querySelectorAll<HTMLElement>("[data-reveal]:not(.in)");
  if (calm() || typeof IntersectionObserver === "undefined") { els.forEach((e) => e.classList.add("in")); return; }
  io ??= new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io!.unobserve(e.target); } }), { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
  els.forEach((e) => io!.observe(e));
}

/** call once at the app root: watches the DOM for new [data-reveal] elements and lights cards under the pointer */
export function startMotion() {
  observe(document);
  new MutationObserver(() => observe(document)).observe(document.body, { childList: true, subtree: true });
  if (calm()) return;
  addEventListener("pointermove", (e) => {
    const el = (e.target as HTMLElement)?.closest?.<HTMLElement>(".glow");
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${e.clientX - r.left}px`);
    el.style.setProperty("--my", `${e.clientY - r.top}px`);
  }, { passive: true });
}

/** counts from the last shown value to `to` over ~700ms */
export function useCount(to: number | undefined) {
  const [v, setV] = useState(to ?? 0);
  const from = useRef(0);
  useEffect(() => {
    if (to === undefined) return;
    if (calm()) { setV(to); from.current = to; return; }
    const a = from.current, t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 700), e = 1 - Math.pow(1 - k, 3);
      setV(Math.round(a + (to - a) * e));
      if (k < 1) raf = requestAnimationFrame(tick); else from.current = to;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to]);
  return v;
}
