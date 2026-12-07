import { useState } from "preact/hooks";
import { receiptsAbi } from "../core/abi";
import type { Ctx } from "../main";
import { usePoll, useNow, Avatar, Pill, Dir, price, fmtR, fmtDur, fmtTime, ago, short, usd, horizonText } from "../ui";
import { roundTime } from "../core/drand";
import { linkMessage } from "../core/tg";

/** The caller's desk: what's open, who pays, what it earned, and the price. */
export function Dashboard({ ctx }: { ctx: Ctx }) {
  const w = ctx.wallet, now = useNow();
  const [busy, setBusy] = useState(""), [err, setErr] = useState(""), [copied, setCopied] = useState(false);
  const [priceIn, setPriceIn] = useState<string | null>(null);
  const [chat, setChat] = useState("");
  const [tg, , ] = usePoll(async () => {
    if (!w || !ctx.net.keeper) return null;
    const [info, l] = await Promise.all([fetch(`${ctx.net.keeper}/tg`).then((r) => r.json()), fetch(`${ctx.net.keeper}/tg/link?address=${w.address}`).then((r) => r.json())]);
    return { ...info, link: l.link as { chat: string } | null };
  }, 20_000, [w?.address, busy]);
  const [d] = usePoll(async () => {
    if (!w) return null;
    const [me, calls, st] = await Promise.all([ctx.ch.caller(w.address), ctx.ch.calls(), ctx.ch.keeperState()]);
    const mine = calls.filter((c) => c.caller.toLowerCase() === w.address.toLowerCase()).reverse();
    const subs = ((st as any)?.subs ?? []).filter((s: any) => s.caller.toLowerCase() === w.address.toLowerCase());
    return { me, mine, subs };
  }, 8_000, [w?.address]);

  if (!w) return <main class="wrap narrow"><div class="kicker">Caller dashboard</div><h1>Your calls, on the record.</h1><p class="lede">Sign in to see your calls, subscribers and earnings.</p><a class="btn seal big" href="#/me">Set up a wallet</a></main>;
  if (!d) return <main class="wrap"><span class="spin" /></main>;
  if (!d.me) return <main class="wrap narrow"><div class="kicker">Caller dashboard</div><h1>You're not a caller yet.</h1><p class="lede">Pick a handle and a monthly price for early access. Your first call takes under a minute.</p><a class="btn seal big" href="#/post">Become a caller</a></main>;

  const me = d.me;
  const earned = d.subs.reduce((s: number, x: any) => s + Number(x.paid) * 0.9, 0) / 1e6;
  const active = new Map<string, number>();
  for (const s of d.subs) active.set(s.follower.toLowerCase(), Math.max(active.get(s.follower.toLowerCase()) ?? 0, s.until));
  const live = [...active].filter(([, u]) => u > now);
  const open = d.mine.filter((c) => c.state === "sealed" || c.state === "revealed");
  const ruled = d.mine.filter((c) => !["sealed", "revealed"].includes(c.state));
  const decided = me.wins + me.losses;
  const link = location.href.split("#")[0] + `#/c/${w.address}`;

  async function savePrice() {
    const v = Number(priceIn);
    if (!(v >= 0 && v <= 10_000)) return setErr("Price must be between $0 and $10,000 per 30 days.");
    setErr(""); setBusy("Updating your price…");
    try {
      const h = await w!.wc.writeContract({ account: w!.wc.account ?? w!.address, chain: w!.wc.chain, address: ctx.net.receipts, abi: receiptsAbi, functionName: "join", args: [me.handle, BigInt(Math.round(v * 1e6))] } as any);
      await ctx.ch.pc.waitForTransactionReceipt({ hash: h }); setPriceIn(null);
    } catch (e: any) { setErr(e.shortMessage ?? e.message); }
    setBusy("");
  }
  async function linkTg() {
    const c = chat.trim().startsWith("@") || chat.trim().startsWith("-") ? chat.trim() : "@" + chat.trim();
    setErr(""); setBusy("Sign to link your channel…");
    try {
      const signature = await w!.wc.signMessage({ account: w!.wc.account ?? w!.address, message: linkMessage(c, w!.address) } as any);
      setBusy("Posting a hello to your channel…");
      const r = await fetch(`${ctx.net.keeper}/tg/link`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address: w!.address, chat: c, signature }) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error);
      setChat("");
    } catch (e: any) { setErr(e.shortMessage ?? e.message); }
    setBusy("");
  }
  return (
    <main class="wrap">
      <div class="row" style="margin-top:20px;gap:14px;flex-wrap:wrap">
        <Avatar a={w.address} handle={me.handle} lg /><div><div class="kicker">Caller dashboard</div><h1 style="margin:6px 0 0;font-size:34px">{me.handle}</h1></div>
        <span class="spacer" />
        <button class="btn" onClick={() => { navigator.clipboard?.writeText(link).catch(() => {}); setCopied(true); setTimeout(() => setCopied(false), 1800); }}>{copied ? "Link copied" : "Copy my profile link"}</button>
        <a class="btn ghost" href={`#/c/${w.address}`}>Public profile</a>
        <a class="btn seal" href="#/post">Post a call</a>
      </div>
      <div class="grid4" style="margin-top:20px">
        <div class="card stat"><div class={`v ${me.score >= 0 ? "pos" : "neg"}`}>{fmtR(me.score)}</div><div class="l">Score</div></div>
        <div class="card stat"><div class="v">{decided ? `${Math.round((me.wins / decided) * 100)}%` : "–"}</div><div class="l">Win rate · {me.wins} / {me.losses}</div></div>
        <div class="card stat"><div class="v">{live.length}</div><div class="l">Paying subscribers</div></div>
        <div class="card stat"><div class="v">${earned.toLocaleString("en-US", { maximumFractionDigits: 2 })}</div><div class="l">Earned, USDT (your 90%)</div></div>
      </div>
      {err && <div class="note err" style="margin-top:12px">{err}</div>}
      {busy && <div class="note info" style="margin-top:12px"><span class="spin" /> {busy}</div>}

      <div class="dash2" style="display:grid;grid-template-columns:1.6fr 1fr;gap:16px;margin-top:28px;align-items:start">
        <div>
          <h2 style="margin-top:0">Open now <span class="faint small">({open.length})</span></h2>
          <div class="card">{open.length === 0 ? <div class="empty">Nothing open. <a href="#/post">Seal a call.</a></div> : open.map((c) => {
            const pub = roundTime(c.revealRound, ctx.net.drand), t = ctx.tokens[c.token];
            return <a class="drow" href={`#/call/${c.id}`}><span class="mono faint">#{c.id}</span>{c.state === "sealed" ? <span class="lock">▮▮▮ sealed</span> : <span><Dir long={c.long} /> <b>{t?.symbol}</b> <span class="mono muted">@ {price(c.entry, t)}</span></span>}<span class="spacer" /><span class="small mono">{c.state === "sealed" ? `public in ${fmtDur(pub - now)}` : `window ${horizonText(c.horizon)} · ends ${fmtTime(c.sealedAt + c.horizon)}`}</span><Pill s={c.state} /></a>;
          })}</div>
          <h2>Ruled <span class="faint small">({ruled.length})</span></h2>
          <div class="card">{ruled.length === 0 ? <div class="empty">No ruled calls yet.</div> : ruled.slice(0, 30).map((c) => {
            const t = ctx.tokens[c.token];
            return <a class="drow" href={`#/call/${c.id}`}><span class="mono faint">#{c.id}</span><span><Dir long={c.long} /> <b>{t?.symbol}</b> <span class="mono muted">@ {price(c.entry, t)}</span></span><span class="spacer" /><span class="faint small">{ago(c.resolvedAt || c.sealedAt)}</span><span class={`mono ${c.points >= 0 ? "pos" : "neg"}`} style="min-width:76px;text-align:right">{fmtR(c.points)}</span></a>;
          })}</div>
        </div>
        <div>
          <h2 style="margin-top:0">Early access price</h2>
          <div class="card pad col">
            <div class="row"><span class="muted">Per 30 days</span><span class="spacer" /><b class="mono" style="font-size:22px">{usd(me.price30d)}</b></div>
            {priceIn === null ? <button class="btn" onClick={() => setPriceIn(String(Number(me.price30d) / 1e6))}>Change price</button> : <>
              <input class="input mono" type="number" min="0" step="1" value={priceIn} onInput={(e) => setPriceIn((e.target as HTMLInputElement).value)} />
              <div class="row" style="gap:8px"><button class="btn seal" onClick={savePrice} disabled={!!busy}>Save</button><button class="btn ghost" onClick={() => setPriceIn(null)}>Cancel</button></div>
              <div class="faint small">Current subscribers keep the time they paid for. New subscribers pay the new price.</div></>}
            <div class="faint small">Subscribers pay in USDT on X Layer: 90% goes straight to your wallet in the same transaction, 10% to Receipts.</div>
          </div>
          <h2>Telegram channel</h2>
          <div class="card pad col">
            {!tg?.enabled ? <div class="muted small">Telegram posting isn't switched on for this network yet.</div>
              : tg.link ? <><div class="row"><span class="muted">Posting to</span><span class="spacer" /><b class="mono">{tg.link.chat}</b></div><div class="faint small">Every call you seal is announced there as a lock card, and posted again with its ruling. Your followers see the record where they already read you.</div></>
              : <>
                <div class="small muted">Post every call to your channel automatically: a lock card when you seal it, the receipt when the chip rules it.</div>
                <ol class="small muted" style="margin:0;padding-left:18px;line-height:1.7"><li>Add <a href={`https://t.me/${tg.bot}`} target="_blank" rel="noopener">@{tg.bot}</a> to your channel as an admin who can post.</li><li>Enter the channel below and sign. No funds move.</li></ol>
                <input class="input mono" placeholder="@your_channel" value={chat} onInput={(e) => setChat((e.target as HTMLInputElement).value)} />
                <button class="btn seal" onClick={linkTg} disabled={!!busy || chat.trim().length < 4}>Link channel</button>
              </>}
          </div>
          <h2>Subscribers <span class="faint small">({live.length} active)</span></h2>
          <div class="card">{active.size === 0 ? <div class="empty">No subscribers yet. Share your profile link: your record does the selling.</div> : [...active].sort((a, b) => b[1] - a[1]).map(([f, u]) => (
            <div class="drow"><span class="mono">{short(f, 4)}</span><span class="spacer" /><span class={`small ${u > now ? "pos" : "faint"}`}>{u > now ? `until ${fmtTime(u)}` : "ended"}</span></div>))}</div>
        </div>
      </div>
    </main>
  );
}
