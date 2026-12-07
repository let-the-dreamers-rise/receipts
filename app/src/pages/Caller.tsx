import { useState } from "preact/hooks";
import type { Address } from "viem";
import type { Ctx } from "../main";
import { usePoll, Avatar, fmtR, usd, short, fmtTime, Modal } from "../ui";
import { CallCard } from "./Home";
import { usdAbi, receiptsAbi } from "../core/abi";
import { followerSecret, followerPublic } from "../wallet";

export function CallerPage({ ctx, addr }: { ctx: Ctx; addr: Address }) {
  const [data, err] = usePoll(async () => {
    const [who, calls] = await Promise.all([ctx.ch.caller(addr), ctx.ch.calls()]);
    const until = ctx.wallet ? await ctx.ch.subscribedUntil(addr, ctx.wallet.address) : 0;
    return { who, calls: calls.filter((c) => c.caller.toLowerCase() === addr.toLowerCase()), until };
  }, 10_000, [addr, ctx.wallet?.address]);
  const [sub, setSub] = useState(false);
  if (err && !data) return <main class="wrap narrow"><div class="note err">{err}</div></main>;
  if (!data) return <main class="wrap"><span class="spin" /></main>;
  const { who, calls, until } = data;
  if (!who) return <main class="wrap narrow"><div class="note info">This address has not joined as a caller.</div></main>;
  const decided = who.wins + who.losses;
  const settled = calls.filter((c) => ["won", "lost", "forfeited"].includes(c.state)).sort((a, b) => a.resolvedAt - b.resolvedAt);
  const active = until > Date.now() / 1000;
  return (
    <main class="wrap">
      <div class="row" style="gap:16px;align-items:center">
        <Avatar a={who.address} handle={who.handle} lg />
        <div><h1 style="margin:0;font-size:32px">{who.handle}</h1><div class="faint mono">{short(who.address, 8)}</div></div>
        <span class="spacer" />
        {active ? <div class="note ok small">Subscribed until {fmtTime(until)}: you read new calls the moment they're sealed.</div>
          : <button class="btn seal big" onClick={() => setSub(true)}>{who.price30d ? `Get calls first · ${usd(who.price30d)}/30 days` : "Follow for free"}</button>}
      </div>
      <div class="grid4" style="margin-top:22px">
        <div class="card stat"><div class={`v ${who.score >= 0 ? "pos" : "neg"}`}>{fmtR(who.score)}</div><div class="l">Score</div></div>
        <div class="card stat"><div class="v">{decided ? `${Math.round((who.wins / decided) * 100)}%` : "–"}</div><div class="l">Win rate</div></div>
        <div class="card stat"><div class="v">{who.wins} / {who.losses}</div><div class="l">Wins / losses</div></div>
        <div class="card stat"><div class="v">{who.calls}</div><div class="l">Calls sealed</div></div>
      </div>
      {settled.length > 1 && (<><h2>Record over time</h2><div class="card pad"><Equity pts={settled.map((c) => c.points).filter((p) => p !== -2147483648)} /></div></>)}
      <h2>Every call, none deleted</h2>
      {calls.length === 0 && <div class="card empty">No calls yet.</div>}
      <div class="feed">{calls.slice().reverse().map((c) => <CallCard ctx={ctx} c={c} who={who} />)}</div>
      {sub && <Subscribe ctx={ctx} caller={who.address} price={who.price30d} onClose={() => setSub(false)} />}
    </main>
  );
}

function Equity({ pts }: { pts: number[] }) {
  const W = 700, H = 160, P = 8;
  let s = 0; const cum = [0, ...pts.map((p) => (s += p))];
  const lo = Math.min(0, ...cum), hi = Math.max(0, ...cum), span = hi - lo || 1;
  const x = (i: number) => P + (i / (cum.length - 1)) * (W - 2 * P), y = (v: number) => H - P - ((v - lo) / span) * (H - 2 * P);
  return (
    <svg class="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Cumulative score in R after each ruled call">
      <line x1={P} x2={W - P} y1={y(0)} y2={y(0)} stroke="var(--line2)" stroke-dasharray="3 4" />
      <path d={cum.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join(" ")} fill="none" stroke={s >= 0 ? "var(--win)" : "var(--loss)"} stroke-width="2" />
      {cum.slice(1).map((v, i) => <circle cx={x(i + 1)} cy={y(v)} r="3" fill={pts[i] >= 0 ? "var(--win)" : "var(--loss)"} />)}
    </svg>
  );
}

function Subscribe({ ctx, caller, price, onClose }: { ctx: Ctx; caller: Address; price: bigint; onClose: () => void }) {
  const [step, setStep] = useState("");
  const [err, setErr] = useState("");
  const [done, setDone] = useState(false);
  const w = ctx.wallet;
  async function go() {
    if (!w) return;
    setErr("");
    try {
      const wait = async (hash: `0x${string}`) => { const r = await ctx.ch.pc.waitForTransactionReceipt({ hash }); if (r.status !== "success") throw new Error("transaction failed"); };
      const write = (address: Address, abi: any, functionName: string, args: unknown[]) => w.wc.writeContract({ account: w.wc.account ?? w.address, chain: w.wc.chain, address, abi, functionName, args } as any);
      if (!(await ctx.ch.followerKey(w.address))) {
        setStep("Creating your follower key (one signature, no funds move)…");
        const pub = followerPublic(await followerSecret(ctx.net, w));
        setStep("Publishing your follower key…");
        await wait(await write(ctx.net.receipts, receiptsAbi, "setFollowerKey", [pub]));
      }
      if (price > 0n) {
        const allowance = await ctx.ch.pc.readContract({ address: ctx.net.usd, abi: usdAbi, functionName: "allowance", args: [w.address, ctx.net.receipts] }) as bigint;
        if (allowance < price) { setStep("Approving USDT…"); await wait(await write(ctx.net.usd, usdAbi, "approve", [ctx.net.receipts, price * 12n])); }
      }
      setStep("Subscribing…");
      await wait(await write(ctx.net.receipts, receiptsAbi, "subscribe", [caller, 1n]));
      setDone(true); setStep("");
    } catch (e: any) { setErr(e.shortMessage ?? e.message); setStep(""); }
  }
  return (
    <Modal onClose={onClose}>
      <h2 style="margin-top:0">Get calls the moment they're made</h2>
      {!w ? (<><p class="muted">You need a wallet first. On testnet we can make one in this browser and top it up for you.</p><a class="btn seal" href="#/me">Set up a wallet</a></>) : done ? (<>
        <div class="note ok">Subscribed for 30 days. Every call this caller seals from now on is encrypted to your key too.</div>
        <div class="row" style="margin-top:14px"><button class="btn" onClick={onClose}>Done</button></div>
      </>) : (<>
        <p class="muted small">{price > 0n ? `${usd(price)} in USDT for 30 days: 90% goes straight to the caller, 10% to Receipts.` : "This caller shares calls for free."} Each new call is sealed to your follower key, so you read it at once. Everyone else waits for the public time-lock.</p>
        <div class="row"><button class="btn seal" onClick={go} disabled={!!step}>{step ? <><span class="spin" /> {step}</> : price > 0n ? `Pay ${usd(price)}` : "Follow"}</button><button class="btn ghost" onClick={onClose}>Cancel</button></div>
        {err && <div class="note err" style="margin-top:12px">{err}</div>}
      </>)}
    </Modal>
  );
}
