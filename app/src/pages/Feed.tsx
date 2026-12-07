import { useEffect, useState } from "preact/hooks";
import type { Address, Hex } from "viem";
import type { Ctx } from "../main";
import { usePoll, useNow, Avatar, Pill, Dir, price, fmtR, fmtDur, fmtTime, ago, short, horizonText, fmtPct, pct } from "../ui";
import { roundTime } from "../core/drand";
import { unwrapKey, openWithKey, type CallBody } from "../core/call";
import { cachedFollowerSecret, followerSecret } from "../wallet";
import { activeSubs, alertsOn, enableAlerts, disableAlerts } from "../alerts";

type Row = { id: number; caller: Address; state: string; revealRound: number; sealedAt: number; snap: number; sealedCall: Hex; keyWraps: Hex; token?: number; long?: boolean; entry?: number; target?: number; stop?: number; horizon?: number; points?: number; note?: string };

/** Everything from the callers you pay for, in one place, readable the moment it's sealed. */
export function Feed({ ctx }: { ctx: Ctx }) {
  const w = ctx.wallet, now = useNow();
  const [secret, setSecret] = useState<Uint8Array | null>(() => (w ? cachedFollowerSecret(ctx.net, w.address) : null));
  const [opened, setOpened] = useState<Record<number, CallBody | null>>({});
  const [err, setErr] = useState("");
  const [alerts, setAlerts] = useState(() => (w ? alertsOn(ctx.net, w.address) : false));
  const [filter, setFilter] = useState<"all" | "sealed" | "live" | "ruled">("all");
  const [st] = usePoll(async () => (w ? ctx.ch.keeperState() : null), 8_000, [w?.address]);

  const follow = w && st ? activeSubs(st, w.address, now) : new Map<string, number>();
  const handles: Record<string, { handle: string }> = (st as any)?.callers ?? {};
  const rows: Row[] = ((st as any)?.calls ?? []).filter((c: Row) => follow.has(c.caller.toLowerCase())).slice().reverse();
  const snaps = new Map(((st as any)?.snaps ?? []).map((s: any) => [s.s, s.prices]));

  // open every sealed call we hold a key wrap for
  useEffect(() => {
    if (!w || !secret) return;
    (async () => {
      const add: Record<number, CallBody | null> = {};
      for (const c of rows) {
        if (c.id in opened || c.state !== "sealed") continue;
        try { const k = await unwrapKey(c.keyWraps, w.address, secret); add[c.id] = k ? await openWithKey(c.sealedCall, k) : null; } catch { add[c.id] = null; }
      }
      if (Object.keys(add).length) setOpened((o) => ({ ...o, ...add }));
    })();
  }, [rows.length, secret, w?.address]);

  if (!w) return (
    <main class="wrap narrow"><div class="kicker">Your feed</div><h1>Every call you pay for, the moment it's sealed.</h1>
      <p class="lede">Sign in with a wallet to see the calls from callers you subscribe to.</p><a class="btn seal big" href="#/me">Set up a wallet</a></main>
  );
  async function unlock() {
    setErr("");
    try { setSecret(await followerSecret(ctx.net, w!)); } catch (e: any) { setErr(e.shortMessage ?? e.message); }
  }
  async function toggleAlerts() {
    setErr("");
    try { if (alerts) { disableAlerts(ctx.net, w!.address); setAlerts(false); } else { await enableAlerts(ctx.net, w!.address); setAlerts(true); } } catch (e: any) { setErr(e.message); }
  }
  const shown = rows.filter((c) => filter === "all" || (filter === "sealed" ? c.state === "sealed" : filter === "live" ? c.state === "revealed" : ["won", "lost", "forfeited", "expired"].includes(c.state)));
  const earlyNow = rows.filter((c) => c.state === "sealed" && opened[c.id]).length;

  return (
    <main class="wrap">
      <div class="section-head" style="margin-top:24px"><div><div class="kicker">Your feed</div><h1 style="margin-top:12px">Read it <em>before</em> the market does.</h1></div>
        <p>Calls from the callers you pay for. A sealed call opens here at once with your follower key; everyone else waits for its drand round.</p></div>

      <div class="grid4" style="margin-top:8px">
        <div class="card stat"><div class="v">{follow.size}</div><div class="l">Callers you follow</div></div>
        <div class="card stat"><div class="v pos">{earlyNow}</div><div class="l">Readable early now</div></div>
        <div class="card stat"><div class="v">{rows.filter((c) => c.state === "revealed").length}</div><div class="l">Live, being ruled</div></div>
        <div class="card stat"><div class="v">{rows.filter((c) => ["won", "lost", "forfeited", "expired"].includes(c.state)).length}</div><div class="l">Ruled</div></div>
      </div>

      <div class="row" style="margin:18px 0 6px;gap:10px;flex-wrap:wrap">
        <div class="seg">{(["all", "sealed", "live", "ruled"] as const).map((f) => <button type="button" class={filter === f ? "on" : ""} onClick={() => setFilter(f)}>{f === "all" ? "All" : f === "sealed" ? "Sealed, early" : f === "live" ? "Live" : "Ruled"}</button>)}</div>
        <span class="spacer" />
        {!secret && <button class="btn seal" onClick={unlock}>Unlock my calls (one signature)</button>}
        <button class={`btn ${alerts ? "" : "ghost"}`} onClick={toggleAlerts}>{alerts ? "Alerts on" : "Alert me on new calls"}</button>
      </div>
      {err && <div class="note err">{err}</div>}

      {follow.size > 0 && <div class="chips" style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0 18px">{[...follow].map(([a, until]) => (
        <a class="card" href={`#/c/${a}`} style="display:flex;align-items:center;gap:10px;padding:8px 12px;border-radius:999px">
          <Avatar a={a} handle={handles[a]?.handle} /><b>{handles[a]?.handle ?? short(a, 4)}</b><span class={`small ${until - now < 3 * 86400 ? "neg" : "faint"}`}>{until - now < 3 * 86400 ? `ends in ${fmtDur(until - now)}` : `until ${fmtTime(until)}`}</span>
        </a>))}</div>}

      {!st && <div class="card empty"><span class="spin" /></div>}
      {st && follow.size === 0 && <div class="card pad"><b>You don't follow anyone yet.</b><div class="muted small" style="margin-top:6px">Pick a caller from the <a href="#/">leaderboard</a> by their record, not their follower count, and subscribe. Their next call lands here the moment it's sealed.</div></div>}
      {st && follow.size > 0 && shown.length === 0 && <div class="card empty">Nothing here yet.</div>}

      <div class="col" style="gap:12px">
        {shown.map((c) => {
          const b = c.state === "sealed" ? opened[c.id] : null;
          const tk = b ? ctx.tokens[b.token] : c.token !== undefined ? ctx.tokens[c.token] : undefined;
          const pub = roundTime(c.revealRound, ctx.net.drand);
          const entry = b ? (snaps.get(c.snap) as number[] | undefined)?.[b.token] : c.entry;
          const L = b ? b.long : c.long, tg = b ? b.target : c.target, sp = b ? b.stop : c.stop, hz = b ? b.horizon : c.horizon;
          const who = handles[c.caller.toLowerCase()]?.handle;
          return (
            <a class="card pad glow feedrow" href={`#/call/${c.id}`} style="display:grid;grid-template-columns:minmax(180px,1.1fr) 2fr auto;gap:18px;align-items:center">
              <div class="row" style="gap:10px"><Avatar a={c.caller} handle={who} /><div><b>{who ?? short(c.caller, 4)}</b><div class="faint small">#{c.id} · sealed {ago(c.sealedAt)}</div></div></div>
              {c.state === "sealed" && !b ? (
                <div class="muted small">{secret ? (opened[c.id] === null ? "Sealed before you subscribed, or to a different key. It opens for everyone at its round." : <span class="spin" />) : "Sealed to your follower key. Unlock to read it now."}</div>
              ) : (
                <div>
                  <div><Dir long={!!L} /> <b>{tk?.symbol}</b> <span class="muted mono">@ {entry ? price(entry, tk) : "…"}</span></div>
                  <div class="mono small" style="margin-top:4px">target {price(tg!, tk)} <span class="faint">({entry ? fmtPct(pct(entry, tg!)) : ""})</span> · stop {price(sp!, tk)} <span class="faint">({entry ? fmtPct(pct(entry, sp!)) : ""})</span> · {horizonText(hz!)}</div>
                  {b?.note && <div class="small muted" style="margin-top:4px;font-style:italic">“{b.note}”</div>}
                </div>
              )}
              <div style="text-align:right">
                <Pill s={c.state} />
                <div class="small mono" style="margin-top:6px">{c.state === "sealed" ? <span class={b ? "pos" : "faint"}>{b ? `early by ${fmtDur(pub - now)}` : `public in ${fmtDur(pub - now)}`}</span> : c.points !== undefined && c.points !== null && c.state !== "revealed" ? <span class={c.points >= 0 ? "pos" : "neg"}>{fmtR(c.points)}</span> : <span class="faint">{horizonText(c.horizon ?? 0)} window</span>}</div>
              </div>
            </a>
          );
        })}
      </div>
    </main>
  );
}
