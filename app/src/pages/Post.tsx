import { useEffect, useState } from "preact/hooks";
import { decodeEventLog, type Address, type Hex } from "viem";
import type { Ctx } from "../main";
import type { Caller } from "../chain";
import { usePoll, price, pct, fmtPct, horizonText, fmtTime } from "../ui";
import { receiptsAbi } from "../core/abi";
import { roundAt } from "../core/drand";
import { newBody, sealBody, wrapKey, commitmentOf, winPoints } from "../core/call";
import { followerSecret, followerPublic, keepMine } from "../wallet";

const HORIZONS = [3600, 4 * 3600, 86400, 3 * 86400, 7 * 86400, 30 * 86400];
const DELAYS = [{ s: 0, l: "Now" }, { s: 900, l: "15 min" }, { s: 3600, l: "1 hour" }, { s: 4 * 3600, l: "4 hours" }, { s: 86400, l: "24 hours" }];

export function Post({ ctx }: { ctx: Ctx }) {
  const w = ctx.wallet;
  const [me, setMe] = useState<Caller | null | undefined>(undefined);
  useEffect(() => { if (w) ctx.ch.caller(w.address).then(setMe); }, [w?.address]);
  if (!w) return (
    <main class="wrap narrow">
      <h1>Post a sealed call</h1>
      <p class="lede">You need a wallet to sign your calls. On testnet we can make one in this browser and top it up for you in one click.</p>
      <a class="btn seal big" href="#/me">Set up a wallet</a>
    </main>
  );
  if (me === undefined) return <main class="wrap narrow"><span class="spin" /></main>;
  if (me === null) return <Join ctx={ctx} onDone={() => ctx.ch.caller(w.address).then(setMe)} />;
  return <NewCall ctx={ctx} me={me} />;
}

function Join({ ctx, onDone }: { ctx: Ctx; onDone: () => void }) {
  const [handle, setHandle] = useState("@");
  const [fee, setFee] = useState("25");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function go(e: Event) {
    e.preventDefault(); setBusy(true); setErr("");
    try {
      const w = ctx.wallet!;
      const hash = await w.wc.writeContract({ account: w.wc.account ?? w.address, chain: w.wc.chain, address: ctx.net.receipts, abi: receiptsAbi, functionName: "join", args: [handle.trim(), BigInt(Math.round(Number(fee || 0) * 1e6))] } as any);
      await ctx.ch.pc.waitForTransactionReceipt({ hash });
      // a caller also gets a follower key, so their own calls are wrapped to them and readable on any device
      if (!(await ctx.ch.followerKey(w.address))) {
        const pub = followerPublic(await followerSecret(ctx.net, w));
        const h2 = await w.wc.writeContract({ account: w.wc.account ?? w.address, chain: w.wc.chain, address: ctx.net.receipts, abi: receiptsAbi, functionName: "setFollowerKey", args: [pub] } as any);
        await ctx.ch.pc.waitForTransactionReceipt({ hash: h2 });
      }
      onDone();
    } catch (x: any) { setErr(x.shortMessage ?? x.message); }
    setBusy(false);
  }
  return (
    <main class="wrap narrow">
      <div class="kicker">Become a caller</div>
      <h1>Start a record nobody can fake</h1>
      <p class="lede">Every call you post is sealed on X Layer and ruled by a public chip. Your wins count. So do your losses. That is what makes your wins worth paying for.</p>
      <form class="card pad col" onSubmit={go}>
        <div class="grid2">
          <div class="field"><label for="h">Handle</label><input id="h" class="input" value={handle} maxLength={32} onInput={(e) => setHandle((e.target as HTMLInputElement).value)} /><div class="hint">Your X or Telegram handle. Link this page from your bio so followers know it's you.</div></div>
          <div class="field"><label for="f">Early access price, USDT per 30 days</label><input id="f" class="input" inputMode="decimal" value={fee} onInput={(e) => setFee((e.target as HTMLInputElement).value)} /><div class="hint">0 = free. You keep 90%, paid out instantly.</div></div>
        </div>
        <div class="row"><button class="btn seal" disabled={busy || handle.trim().length < 2}>{busy ? <><span class="spin" /> Joining…</> : "Join as a caller"}</button></div>
        {err && <div class="note err">{err}</div>}
      </form>
    </main>
  );
}

function NewCall({ ctx, me }: { ctx: Ctx; me: Caller }) {
  const [snap] = usePoll(async () => { const n = await ctx.ch.snapCount(); return n ? ctx.ch.snap(n, ctx.tokens.length) : null; }, 10_000);
  const [token, setToken] = useState(0);
  const [long, setLong] = useState(true);
  const [target, setTarget] = useState("");
  const [stop, setStop] = useState("");
  const [horizon, setHorizon] = useState(86400);
  const [delay, setDelay] = useState(3600);
  const [note, setNote] = useState("");
  const [step, setStep] = useState("");
  const [err, setErr] = useState("");
  const t = ctx.tokens[token];
  const entry = snap?.prices[token] ?? 0;
  const units = (s: string) => Math.round(Number(s) * 10 ** (t?.decimals ?? 0));
  const tg = units(target), sp = units(stop);
  const sane = entry > 0 && tg > 0 && sp > 0 && (long ? tg > entry && sp < entry : tg < entry && sp > entry);
  const r = sane ? winPoints(entry, tg, sp) / 64 : 0;
  useEffect(() => { // sensible defaults when the token or side changes
    if (!entry) return;
    const f = (x: number) => (x / 10 ** t.decimals).toFixed(t.decimals);
    setTarget(f(entry * (long ? 1.05 : 0.95))); setStop(f(entry * (long ? 0.97 : 1.03)));
  }, [token, long, !!entry]);

  async function seal() {
    const w = ctx.wallet!;
    setErr("");
    try {
      setStep("Collecting your subscribers' keys…");
      const st = await ctx.ch.keeperState();
      const now = Date.now() / 1000;
      const cands = new Set<string>([w.address.toLowerCase()]);
      for (const s of (st as any)?.subs ?? []) if (s.caller.toLowerCase() === w.address.toLowerCase() && s.until > now) cands.add(s.follower.toLowerCase());
      for (const a of await ctx.ch.recentSubscribers(w.address)) cands.add(a.toLowerCase());
      const to: { addr: Address; key: Hex }[] = [];
      for (const a of cands) { // every subscriber is re-checked on chain
        const key = await ctx.ch.followerKey(a as Address);
        const ok = a === w.address.toLowerCase() || (await ctx.ch.subscribedUntil(w.address, a as Address)) > now;
        if (key && ok) to.push({ addr: a as Address, key });
      }
      setStep("Sealing the call in your browser…");
      const body = newBody({ token, long, target: tg, stop: sp, horizon, note: note.trim() });
      const round = roundAt(Math.floor(Date.now() / 1000) + Math.max(delay, 6), ctx.net.drand) + 1;
      const { sealed, K } = await sealBody(body, round, ctx.net.drand);
      const wraps = await wrapKey(K, to);
      setStep("Sign to post it on X Layer…");
      const hash = await w.wc.writeContract({ account: w.wc.account ?? w.address, chain: w.wc.chain, address: ctx.net.receipts, abi: receiptsAbi, functionName: "sealCall", args: [commitmentOf(w.address, body), BigInt(round), sealed, wraps] } as any);
      setStep("Waiting for the block…");
      const rc = await ctx.ch.pc.waitForTransactionReceipt({ hash });
      if (rc.status !== "success") throw new Error("The transaction failed.");
      const ev = rc.logs.map((l) => { try { return decodeEventLog({ abi: receiptsAbi, data: l.data, topics: l.topics }) as any; } catch { return null; } }).find((x) => x?.eventName === "CallSealed");
      if (!ev) throw new Error("Posted, but could not find it. Check your caller page.");
      const id = Number(ev.args.id);
      keepMine(ctx.net, id, body);
      location.hash = `#/call/${id}`;
    } catch (x: any) { setErr(x.shortMessage ?? x.message); setStep(""); }
  }

  return (
    <main class="wrap narrow">
      <div class="kicker">{me.handle} · new call</div>
      <h1>Post a sealed call</h1>
      <p class="lede">Only a fingerprint goes public now. Your subscribers read it at once; everyone else when the time-lock opens. The entry is the tape price at the block you seal in.</p>
      <div class="card pad col" style="gap:16px">
        <div class="field"><label>Token</label>
          <div class="seg">{ctx.tokens.map((x, i) => <button type="button" class={i === token ? "on" : ""} onClick={() => setToken(i)}>{x.symbol}</button>)}</div>
          <div class="hint">tape now: {entry ? price(entry, t) : "waiting for the first snapshot…"}</div>
        </div>
        <div class="field"><label>Direction</label>
          <div class="seg"><button type="button" class={long ? "on long" : ""} onClick={() => setLong(true)}>Long</button><button type="button" class={!long ? "on short" : ""} onClick={() => setLong(false)}>Short</button></div>
        </div>
        <div class="grid2">
          <div class="field"><label for="tg">Target</label><input id="tg" class="input mono" inputMode="decimal" value={target} onInput={(e) => setTarget((e.target as HTMLInputElement).value)} /><div class="hint">{entry && tg ? fmtPct(pct(entry, tg)) : ""}</div></div>
          <div class="field"><label for="sp">Stop</label><input id="sp" class="input mono" inputMode="decimal" value={stop} onInput={(e) => setStop((e.target as HTMLInputElement).value)} /><div class="hint">{entry && sp ? fmtPct(pct(entry, sp)) : ""}</div></div>
        </div>
        <div class="field"><label>Window</label><div class="seg">{HORIZONS.map((h) => <button type="button" class={h === horizon ? "on" : ""} onClick={() => setHorizon(h)}>{horizonText(h)}</button>)}</div><div class="hint">Win if the target is touched first, lose if the stop is, expire if neither.</div></div>
        <div class="field"><label>Public after</label><div class="seg">{DELAYS.map((d) => <button type="button" class={d.s === delay ? "on" : ""} onClick={() => setDelay(d.s)}>{d.l}</button>)}</div><div class="hint">Subscribers get it at once. Public at about {fmtTime(Math.floor(Date.now() / 1000) + Math.max(delay, 6))} (drand round {roundAt(Math.floor(Date.now() / 1000) + Math.max(delay, 6), ctx.net.drand) + 1}).</div></div>
        <div class="field"><label for="n">Thesis (optional, sealed with the call)</label><textarea id="n" class="input" rows={2} maxLength={280} value={note} onInput={(e) => setNote((e.target as HTMLTextAreaElement).value)} placeholder="Why you're taking it" /></div>
        {entry > 0 && !sane && <div class="note warn">{long ? "A long needs the target above and the stop below the current price." : "A short needs the target below and the stop above the current price."}</div>}
        {sane && <div class="note info mono small">If it wins: {fmtPct(pct(entry, tg))} for {fmtPct(pct(entry, sp))} risked = +{Math.min(r, 10).toFixed(2)}R. If it loses: −1R.</div>}
        <div class="row"><button class="btn seal big" disabled={!sane || !!step} onClick={seal}>{step ? <><span class="spin" /> {step}</> : "Seal and post"}</button></div>
        {err && <div class="note err">{err}</div>}
      </div>
      <p class="faint">Not investment advice. Receipts records calls; it does not recommend trades.</p>
    </main>
  );
}
