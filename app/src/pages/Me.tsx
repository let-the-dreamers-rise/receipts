import { useState } from "preact/hooks";
import { formatEther, type Address } from "viem";
import type { Ctx } from "../main";
import { usePoll, short, fmtTime, usd } from "../ui";
import { usdAbi, receiptsAbi } from "../core/abi";
import { browserWallet, injectedWallet, injected, forgetBrowserWallet, exportBrowserKey, followerSecret, followerPublic } from "../wallet";

export function Me({ ctx }: { ctx: Ctx }) {
  const w = ctx.wallet;
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [data] = usePoll(async () => {
    if (!w) return null;
    const [okb, bal, fkey, me, st] = await Promise.all([
      ctx.ch.pc.getBalance({ address: w.address }),
      ctx.ch.pc.readContract({ address: ctx.net.usd, abi: usdAbi, functionName: "balanceOf", args: [w.address] }) as Promise<bigint>,
      ctx.ch.followerKey(w.address), ctx.ch.caller(w.address), ctx.ch.keeperState(),
    ]);
    const subs = ((st as any)?.subs ?? []).filter((s: any) => s.follower.toLowerCase() === w.address.toLowerCase());
    const latest = new Map<string, number>();
    for (const s of subs) latest.set(s.caller.toLowerCase(), Math.max(latest.get(s.caller.toLowerCase()) ?? 0, s.until));
    return { okb, bal, fkey, me, subs: [...latest.entries()] };
  }, 8_000, [w?.address]);

  async function run(label: string, fn: () => Promise<unknown>) {
    setErr(""); setBusy(label);
    try { await fn(); } catch (e: any) { setErr(e.shortMessage ?? e.message); }
    setBusy("");
  }
  const topUp = (a: Address) => run("Topping up…", async () => {
    if (!ctx.net.keeper) throw new Error("No keeper configured for top-ups.");
    const r = await fetch(`${ctx.net.keeper}/drip`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address: a }) });
    const j = await r.json(); if (!r.ok) throw new Error(j.error ?? "top-up failed");
    if (j.gas) await ctx.ch.pc.waitForTransactionReceipt({ hash: j.gas });
    if (j.usd) await ctx.ch.pc.waitForTransactionReceipt({ hash: j.usd });
  });
  const makeLocal = () => run("Creating a wallet…", async () => { const nw = browserWallet(ctx.net, true)!; ctx.setWallet(nw); await topUp(nw.address); });
  const connect = () => run("Connecting…", async () => ctx.setWallet(await injectedWallet(ctx.net)));
  const setKey = () => run("Publishing your follower key…", async () => {
    const pub = followerPublic(await followerSecret(ctx.net, w!));
    const hash = await w!.wc.writeContract({ account: w!.wc.account ?? w!.address, chain: w!.wc.chain, address: ctx.net.receipts, abi: receiptsAbi, functionName: "setFollowerKey", args: [pub] } as any);
    await ctx.ch.pc.waitForTransactionReceipt({ hash });
  });

  if (!w) return (
    <main class="wrap narrow">
      <h1>Your wallet</h1>
      <p class="lede">Callers sign their calls; followers pay for early access. Pick how you want to sign.</p>
      <div class="grid2">
        {ctx.net.testnet && <div class="card pad col">
          <b>Quick start: a test wallet in this browser</b>
          <span class="muted small">No install. We create a key in this browser and top it up with test OKB for gas and 1,000 test USDT. Good for trying Receipts on testnet.</span>
          <button class="btn seal" onClick={makeLocal} disabled={!!busy}>{busy || "Create and top up"}</button>
        </div>}
        <div class="card pad col">
          <b>Use OKX Wallet or MetaMask</b>
          <span class="muted small">Connect your own wallet. We'll add {ctx.net.name} to it if needed.</span>
          <button class="btn" onClick={connect} disabled={!!busy || !injected()}>{injected() ? "Connect wallet" : "No wallet found in this browser"}</button>
        </div>
      </div>
      {err && <div class="note err" style="margin-top:12px">{err}</div>}
    </main>
  );

  return (
    <main class="wrap narrow">
      <div class="kicker">{w.kind === "browser" ? "Test wallet in this browser" : "Connected wallet"}</div>
      <h1 class="mono" style="font-size:24px;word-break:break-all">{w.address}</h1>
      <div class="grid2" style="margin-top:16px">
        <div class="card stat"><div class="v">{data ? Number(formatEther(data.okb)).toFixed(4) : "–"}</div><div class="l">{ctx.net.testnet ? "Test OKB (gas)" : "OKB"}</div></div>
        <div class="card stat"><div class="v">{data ? usd(data.bal) : "–"}</div><div class="l">{ctx.net.testnet ? "Test USDT" : "USDT"}</div></div>
      </div>
      <div class="row" style="margin-top:12px">
        {ctx.net.testnet && <button class="btn" onClick={() => topUp(w.address)} disabled={!!busy}>Top up test funds</button>}
        {ctx.net.explorer && <a class="btn ghost" href={`${ctx.net.explorer}/address/${w.address}`} target="_blank" rel="noopener">View on explorer</a>}
        {w.kind === "browser" && <button class="btn ghost" onClick={() => setShowKey(!showKey)}>{showKey ? "Hide key" : "Back up key"}</button>}
        <button class="btn ghost" onClick={() => { if (w.kind === "browser" && !confirm0()) return; if (w.kind === "browser") forgetBrowserWallet(ctx.net); ctx.setWallet(null); }}>Sign out</button>
      </div>
      {showKey && <div class="note warn mono small break" style="margin-top:12px">{exportBrowserKey(ctx.net)}<div class="faint" style="margin-top:6px">Test key only. Anyone with it controls this test wallet.</div></div>}
      {busy && <div class="note info" style="margin-top:12px"><span class="spin" /> {busy}</div>}
      {err && <div class="note err" style="margin-top:12px">{err}</div>}

      <h2>Follower key</h2>
      <div class="card pad">
        {data?.fkey ? <div class="small">Published: <code>{short(data.fkey, 10)}</code>. Callers you subscribe to seal each new call to this key. It comes from one signature, so it works on any device with this wallet.</div>
          : <><div class="small muted">Publish a follower key so the callers you pay can seal their calls to you. One signature, no funds move.</div><button class="btn seal" style="margin-top:10px" onClick={setKey} disabled={!!busy}>Create my follower key</button></>}
      </div>

      <h2>Subscriptions</h2>
      <div class="card pad">
        {!data?.subs.length ? <div class="muted small">None yet. Find a caller on the <a href="#/">leaderboard</a>.</div> :
          data.subs.map(([a, until]) => <div class="row" style="padding:6px 0"><a href={`#/c/${a}`}>{short(a)}</a><span class="spacer" /><span class={until > Date.now() / 1000 ? "pos small" : "faint"}>{until > Date.now() / 1000 ? `until ${fmtTime(until)}` : "ended"}</span></div>)}
      </div>

      <h2>As a caller</h2>
      <div class="card pad">
        {data?.me ? <div class="row"><span>You call as <b>{data.me.handle}</b>.</span><span class="spacer" /><a class="btn sm" href={`#/c/${w.address}`}>My record</a><a class="btn sm seal" href="#/post">Post a call</a></div>
          : <div class="row"><span class="muted small">Not a caller yet.</span><span class="spacer" /><a class="btn sm seal" href="#/post">Become a caller</a></div>}
      </div>
    </main>
  );
}
// a browser wallet is lost if you sign out without a backup: ask first
function confirm0() { try { return window.confirm("Sign out and forget this test wallet? Back up the key first if you want it again."); } catch { return true; } }
