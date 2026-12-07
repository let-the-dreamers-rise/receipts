import { useState } from "preact/hooks";
import type { Ctx } from "../main";
import { usePoll } from "../ui";
import { CallCard } from "./Home";

const STATES = { all: "All", sealed: "Sealed", revealed: "Live", won: "Won", lost: "Lost" } as const;
type St = keyof typeof STATES;

/** Every call on the record, filterable. Nothing here can be hidden by the caller. */
export function Explore({ ctx }: { ctx: Ctx }) {
  const q0 = new URLSearchParams(location.hash.split("?")[1] ?? "");
  const [q, setQ] = useState(q0.get("q") ?? "");
  const [tok, setTok] = useState<number | -1>(-1);
  const [st, setSt] = useState<St>((q0.get("state") as St) ?? "all");
  const [dir, setDir] = useState<"all" | "long" | "short">("all");
  const [sort, setSort] = useState<"new" | "best" | "worst">("new");
  const [n, setN] = useState(30);
  const [data, err] = usePoll(async () => { const [callers, calls] = await Promise.all([ctx.ch.callers(), ctx.ch.calls()]); return { callers, calls }; }, 12_000);
  const by = new Map((data?.callers ?? []).map((c) => [c.address.toLowerCase(), c]));
  const needle = q.trim().toLowerCase().replace(/^@/, "");
  let rows = (data?.calls ?? []).filter((c) => {
    const who = by.get(c.caller.toLowerCase());
    if (needle && !(who?.handle.toLowerCase().replace(/^@/, "").includes(needle) || c.caller.toLowerCase().includes(needle) || String(c.id) === needle)) return false;
    if (st !== "all" && !(st === "lost" ? c.state === "lost" || c.state === "forfeited" : c.state === st)) return false;
    if (c.state !== "sealed" && tok >= 0 && c.token !== tok) return false;
    if (c.state === "sealed" && (tok >= 0 || dir !== "all")) return false; // a sealed call's token and side are secret
    if (c.state !== "sealed" && dir !== "all" && c.long !== (dir === "long")) return false;
    return true;
  });
  const ruled = (s: string) => ["won", "lost", "forfeited"].includes(s);
  rows = sort === "new" ? rows.slice().reverse() : rows.filter((c) => ruled(c.state)).sort((a, b) => (sort === "best" ? b.points - a.points : a.points - b.points));
  const counts = (s: St) => (data?.calls ?? []).filter((c) => s === "all" || (s === "lost" ? c.state === "lost" || c.state === "forfeited" : c.state === s)).length;
  return (
    <main class="wrap">
      <div class="section-head" style="margin-top:24px"><div><div class="kicker">Explore</div><h1 style="margin-top:12px">Every call. <em>None deleted.</em></h1></div>
        <p>All {data?.calls.length ?? "…"} calls on the record, from every caller. A sealed call hides its token and side until its round, so filters by token or side only match calls that are open.</p></div>
      <div class="filters">
        <input class="input" placeholder="Search a caller, address or call #" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} aria-label="Search" />
        <div class="seg">{(Object.keys(STATES) as St[]).map((s) => <button type="button" class={st === s ? "on" : ""} onClick={() => setSt(s)}>{STATES[s]} <span class="faint">{data ? counts(s) : ""}</span></button>)}</div>
        <div class="seg"><button type="button" class={tok === -1 ? "on" : ""} onClick={() => setTok(-1)}>Any token</button>{ctx.tokens.map((t, i) => <button type="button" class={tok === i ? "on" : ""} onClick={() => setTok(i)}>{t.symbol}</button>)}</div>
        <div class="seg"><button type="button" class={dir === "all" ? "on" : ""} onClick={() => setDir("all")}>Both</button><button type="button" class={dir === "long" ? "on long" : ""} onClick={() => setDir("long")}>Long</button><button type="button" class={dir === "short" ? "on short" : ""} onClick={() => setDir("short")}>Short</button></div>
        <div class="seg"><button type="button" class={sort === "new" ? "on" : ""} onClick={() => setSort("new")}>Newest</button><button type="button" class={sort === "best" ? "on" : ""} onClick={() => setSort("best")}>Best R</button><button type="button" class={sort === "worst" ? "on" : ""} onClick={() => setSort("worst")}>Worst R</button></div>
      </div>
      {err && !data && <div class="note err">Could not read the chain: {err}</div>}
      {!data && !err && <div class="card empty"><span class="spin" /></div>}
      {data && rows.length === 0 && <div class="card empty">No calls match. <a href="#/calls" onClick={() => { setQ(""); setSt("all"); setTok(-1); setDir("all"); setSort("new"); }}>Clear filters</a></div>}
      <div class="feed">{rows.slice(0, n).map((c, i) => <CallCard ctx={ctx} c={c} who={by.get(c.caller.toLowerCase())} i={i} />)}</div>
      {rows.length > n && <div style="text-align:center;margin-top:18px"><button class="btn" onClick={() => setN(n + 30)}>Show more ({rows.length - n} left)</button></div>}
    </main>
  );
}
