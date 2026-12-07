import { useEffect, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import type { Call, Token } from "./chain";

export const short = (h?: string, n = 6) => (h ? `${h.slice(0, 2 + n)}…${h.slice(-4)}` : "");
export const fmtTime = (unix: number) => new Date(unix * 1000).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
export function fmtDur(s: number) {
  s = Math.max(0, Math.floor(s));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  const p = (v: number) => String(v).padStart(2, "0");
  return d ? `${d}d ${p(h)}:${p(m)}:${p(x)}` : h ? `${p(h)}:${p(m)}:${p(x)}` : `${p(m)}:${p(x)}`;
}
export function ago(unix: number) {
  const s = Date.now() / 1000 - unix;
  if (s < 60) return "just now"; if (s < 3600) return `${Math.floor(s / 60)}m ago`; if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
export const horizonText = (s: number) => (s % 86400 === 0 ? `${s / 86400}d` : s % 3600 === 0 ? `${s / 3600}h` : `${Math.round(s / 60)}m`);
export function price(units: number, t?: Token) {
  if (!t) return String(units);
  const v = units / 10 ** t.decimals;
  return v.toLocaleString("en-US", { minimumFractionDigits: Math.min(t.decimals, 2), maximumFractionDigits: t.decimals });
}
export const pct = (a: number, b: number) => ((b - a) / a) * 100;
export const fmtPct = (x: number) => `${x >= 0 ? "+" : ""}${x.toFixed(2)}%`;
export const fmtR = (pts: number) => pts === -2147483648 ? "scoring" : `${pts >= 0 ? "+" : ""}${(pts / 64).toFixed(2)}R`; // points are 1/64 R; the minimum int32 means the score chip run is still owed
export const usd = (v: bigint) => `$${(Number(v) / 1e6).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

export function useNow(ms = 1000) {
  const [t, setT] = useState(Date.now() / 1000);
  useEffect(() => { const i = setInterval(() => setT(Date.now() / 1000), ms); return () => clearInterval(i); }, [ms]);
  return t;
}
export function usePoll<T>(fn: () => Promise<T>, ms: number, deps: unknown[] = []) {
  const [v, setV] = useState<T | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true, t: any;
    const go = async () => { try { const x = await fn(); if (live) { setV(x); setErr(""); } } catch (e: any) { if (live) setErr(e.shortMessage ?? e.message); } if (live) t = setTimeout(go, ms); };
    go();
    return () => { live = false; clearTimeout(t); };
  }, deps);
  return [v, err] as const;
}

export function Mark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <path d="M7 3h18v26l-3-2-3 2-3-2-3 2-3-2-3 2z" fill="var(--paper)" />
      <path d="M11 10h10M11 14h10M11 18h6" stroke="var(--ink)" stroke-width="2" stroke-linecap="round" />
      <circle cx="22" cy="21" r="5" fill="var(--seal)" />
      <path d="M19.8 21.2l1.6 1.6 3-3.3" stroke="#1b1300" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  );
}
export function Top({ netName, route, me }: { netName: string; route: string; me?: string }) {
  const on = (p: string) => (route === p || (p !== "/" && route.startsWith(p)) ? "on" : "");
  return (
    <header class="top">
      <div class="top-in">
        <a class="brand" href="#/"><Mark /> Receipts</a>
        <span class="netpill">{netName}</span>
        <nav>
          <a class={on("/")} href="#/">Leaderboard</a>
          <a class={`${on("/calls")} hide-sm`} href="#/calls">Explore</a>
          {me && <a class={on("/feed")} href="#/feed">Feed</a>}
          {me && <a class={`${on("/dashboard")} hide-sm`} href="#/dashboard">Dashboard</a>}
          <a class={`${on("/how")} hide-sm`} href="#/how">How it works</a>
          <a class={on("/me")} href="#/me">{me ? short(me, 4) : "Wallet"}</a>
          <a class={`cta ${on("/post")}`} href="#/post">Post a call</a>
        </nav>
      </div>
    </header>
  );
}
export function Pill({ s }: { s: string }) { return <span class={`pill ${s}`}>{s === "revealed" ? "open" : s}</span>; }
export function Dir({ long }: { long: boolean }) { return <span class={`dir ${long ? "long" : "short"}`}>{long ? "LONG" : "SHORT"}</span>; }
const HUES = [12, 38, 160, 200, 260, 290, 330, 100];
export function Avatar({ a, handle, lg }: { a: string; handle?: string; lg?: boolean }) {
  const h = HUES[parseInt(a.slice(2, 4), 16) % HUES.length];
  return <div class={`avatar ${lg ? "lg" : ""}`} style={`background:hsl(${h} 55% 40%)`}>{(handle ?? "?").replace(/^@/, "").slice(0, 2).toUpperCase()}</div>;
}
export function Proof({ state, title, children }: { state: "ok" | "wait" | "bad" | "run"; title: ComponentChildren; children?: ComponentChildren }) {
  return (
    <div class="proof">
      <div class={`ic ${state === "run" ? "wait" : state}`}>{state === "ok" ? "✓" : state === "bad" ? "!" : state === "run" ? <span class="spin" /> : "·"}</div>
      <div style="min-width:0"><div style="font-weight:600">{title}</div>{children && <div class="small muted break">{children}</div>}</div>
    </div>
  );
}
export function Modal({ children, onClose }: { children: ComponentChildren; onClose?: () => void }) {
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === "Escape") onClose?.(); };
    addEventListener("keydown", f); return () => removeEventListener("keydown", f);
  }, [onClose]);
  return <div class="scrim" role="dialog" aria-modal="true" onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}><div class="card pad modal">{children}</div></div>;
}
/** price path since the seal, with the target and stop lines */
export function TapeChart({ c, points, t }: { c: Call; points: { at: number; p: number }[]; t?: Token }) {
  const W = 640, H = 220, P = 10, R = 60;
  const all = [...points.map((x) => x.p), c.target, c.stop, c.entry];
  const lo = Math.min(...all), hi = Math.max(...all), span = hi - lo || 1;
  const t0 = c.sealedAt, end = c.sealedAt + c.horizon;
  const t1 = Math.min(end, Math.max(c.sealedAt + 60, ...(points.length ? [points[points.length - 1].at] : [])));
  const x = (at: number) => P + ((at - t0) / (t1 - t0 || 1)) * (W - P - R);
  const y = (p: number) => H - 22 - ((p - lo) / span) * (H - 40);
  const path = [{ at: t0, p: c.entry }, ...points].map((q, i) => `${i ? "L" : "M"}${x(q.at).toFixed(1)},${y(q.p).toFixed(1)}`).join(" ");
  const line = (p: number, col: string, label: string) => (<>
    <line x1={P} x2={W - R} y1={y(p)} y2={y(p)} stroke={col} stroke-dasharray="4 4" stroke-width="1.2" />
    <text x={W - R + 6} y={y(p) + 4} fill={col} font-size="11" font-family="ui-monospace, monospace">{label} {price(p, t)}</text>
  </>);
  return (
    <svg class="chart" viewBox={`0 0 ${W + 60} ${H}`} role="img" aria-label="Price on the tape since the call was sealed">
      {line(c.target, "var(--win)", "target")}
      {line(c.stop, "var(--loss)", "stop")}
      {line(c.entry, "var(--faint)", "entry")}
      <path d={path} fill="none" stroke="var(--fg)" stroke-width="1.8" stroke-linejoin="round" />
      <text x={P} y={H - 4} fill="var(--faint)" font-size="11" font-family="ui-monospace, monospace">sealed {fmtTime(t0)}</text>
      <text x={W - R} y={H - 4} fill="var(--faint)" font-size="11" font-family="ui-monospace, monospace" text-anchor="end">{points.length} snapshots</text>
    </svg>
  );
}
