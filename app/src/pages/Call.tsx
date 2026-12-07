import { useEffect, useState } from "preact/hooks";
import type { Hex } from "viem";
import type { Ctx } from "../main";
import type { Call, Caller, Snap, Token } from "../chain";
import { usePoll, useNow, Avatar, Pill, Dir, Proof, TapeChart, price, pct, fmtPct, fmtR, fmtDur, fmtTime, short, horizonText } from "../ui";
import { roundTime, httpSource } from "../core/drand";
import { openWithBeacon, openWithKey, unwrapKey, commitmentOf, type CallBody } from "../core/call";
import { callInput, referenceOutcome, scoreInput, referencePoints, QB } from "../core/scorer";
import { pack, unpack } from "../core/chip";
import { cachedFollowerSecret, followerSecret, mine } from "../wallet";

type Opened = { body: CallBody; how: "public" | "subscriber" | "mine" };
type Chip = { state: "idle" | "run" | "ok" | "bad"; gates?: number; ms?: number; local?: string; chain?: string; stored?: string; ref?: string; score?: { gates: number; ms: number; local: number; chain: number; ref: number; stored: number } };
function shareUrl(c: Call, handle?: string, sym?: string, long?: boolean) {
  const link = location.href.split("#")[0] + `#/call/${c.id}`;
  const text = c.state === "sealed" ? `I just sealed a call on X Layer. You can't see it yet, and I can't change it. It opens on its own at drand round ${c.revealRound}.`
    : c.state === "won" ? `Called it: ${long ? "LONG" : "SHORT"} ${sym} won (${fmtR(c.points)}). Sealed before the move, ruled by a public TapeOut chip.`
    : c.state === "lost" || c.state === "forfeited" ? `${long ? "LONG" : "SHORT"} ${sym} hit the stop (${fmtR(c.points)}). Losses stay on my record too.`
    : `${long ? "LONG" : "SHORT"} ${sym} is live on Receipts, sealed before the move.`;
  return `https://x.com/intent/post?text=${encodeURIComponent(`${text}\n\n${handle ?? ""} on Receipts`)}&url=${encodeURIComponent(link)}`;
}
const verdict = (win: boolean, loss: boolean) => (loss ? "loss" : win ? "win" : "open");

export function CallPage({ ctx, id }: { ctx: Ctx; id: number }) {
  const now = useNow();
  const [c, cErr] = usePoll(() => ctx.ch.call(id), 8_000, [id]);
  const [who, setWho] = useState<Caller | null>(null);
  const [blob, setBlob] = useState<{ sealedCall: Hex; keyWraps: Hex; tx: Hex } | null>(null);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [early, setEarly] = useState("");
  const [msg, setMsg] = useState("");
  const [entrySnap, setEntrySnap] = useState<Snap | null>(null);
  const [tape, setTape] = useState<{ at: number; p: number }[]>([]);
  const [chip, setChip] = useState<Chip>({ state: "idle" });
  const t: Token | undefined = c ? ctx.tokens[c.state === "sealed" ? (opened?.body.token ?? 0) : c.token] : undefined;

  useEffect(() => { if (c) { ctx.ch.caller(c.caller).then(setWho); ctx.ch.sealedBlob(c).then(setBlob).catch((e) => setMsg(e.message)); ctx.ch.snap(c.snapAtSeal, ctx.tokens.length).then(setEntrySnap); } }, [c?.id]);
  // try every way this viewer can read the call: their own, a subscriber key wrap, or the public time-lock
  useEffect(() => {
    if (!c || !blob || opened) return;
    (async () => {
      const m = mine(ctx.net, c.id);
      if (m && commitmentOf(c.caller, m) === c.commitment) return setOpened({ body: m, how: "mine" });
      const w = ctx.wallet, sec = w && cachedFollowerSecret(ctx.net, w.address);
      if (w && sec) { const k = await unwrapKey(blob.keyWraps, w.address, sec); if (k) return setOpened({ body: await openWithKey(blob.sealedCall, k), how: w.address.toLowerCase() === c.caller.toLowerCase() ? "mine" : "subscriber" }); }
      if (now >= roundTime(c.revealRound, ctx.net.drand)) {
        try { const r = await openWithBeacon(blob.sealedCall, httpSource(ctx.net.drand, ctx.net.drandApi), ctx.net.drand); setOpened({ body: r.body, how: "public" }); } catch {}
      }
    })();
  }, [c?.id, blob, ctx.wallet, Math.floor(now / 5)]);
  // price history from the keeper's index (each point also on chain, see the entry proof)
  useEffect(() => {
    if (!c || c.state === "sealed") return;
    ctx.ch.keeperState().then((s) => {
      if (!s) return;
      const end = c.sealedAt + c.horizon, until = c.resolvedAt || Infinity;
      setTape(s.snaps.filter((x) => x.s > c.snapAtSeal && x.at <= end && x.at <= until).map((x) => ({ at: x.at, p: x.prices[c.token] })));
    });
  }, [c?.id, c?.state, c?.scanned]);

  if (cErr && !c) return <main class="wrap narrow"><div class="note err">{cErr.includes("revert") ? "There is no call with this number." : cErr}</div></main>;
  if (!c) return <main class="wrap narrow"><span class="spin" /></main>;
  const pub = roundTime(c.revealRound, ctx.net.drand);
  const body = opened?.body;
  const known = c.state !== "sealed" ? { token: c.token, long: c.long, target: c.target, stop: c.stop, horizon: c.horizon } : body;
  const entry = c.state !== "sealed" ? c.entry : body && entrySnap ? entrySnap.prices[body.token] : 0;
  const ended = ["won", "lost", "expired", "forfeited"].includes(c.state);
  const tk = known ? ctx.tokens[known.token] : undefined;

  async function tryEarly() {
    setEarly("");
    try { await openWithBeacon(blob!.sealedCall, async () => null, ctx.net.drand); setEarly("It opened. That should be impossible: please report it."); }
    catch { setEarly(`Refused. Round ${c!.revealRound.toLocaleString()} has not been signed, so the key that opens this call does not exist yet: not with the caller, not with Receipts, not anywhere.`); }
  }
  async function readAsSubscriber() {
    setMsg("");
    if (!ctx.wallet) return (location.hash = "#/me");
    try {
      const sec = await followerSecret(ctx.net, ctx.wallet);
      const k = await unwrapKey(blob!.keyWraps, ctx.wallet.address, sec);
      if (!k) return setMsg("This call was not sealed to your key. Subscribe to this caller and set up your follower key; you'll read their next calls the moment they're made.");
      setOpened({ body: await openWithKey(blob!.sealedCall, k), how: "subscriber" });
    } catch (e: any) { setMsg(e.shortMessage ?? e.message); }
  }
  async function rerun() {
    if (!c || !known) return;
    setChip({ state: "run" });
    try {
      const R = await ctx.ch.loadCircuit(ctx.net.processor, BigInt(ctx.net.chipId));
      const top = R.get(ctx.net.processor, BigInt(ctx.net.chipId));
      const inp = { valid: true, long: c.long, max: BigInt(c.hi), min: BigInt(c.lo), target: BigInt(c.target), stop: BigInt(c.stop) };
      const t0 = performance.now();
      const [w, nl] = R.run(top.net, 2, callInput(inp));
      const ms = performance.now() - t0;
      const local = verdict(w, !nl);
      const ev = await ctx.ch.chipEval(pack(callInput(inp)));
      const chain = verdict((ev[0] & 1) === 1, (ev[0] & 2) === 0);
      const ref = referenceOutcome(inp), refV = verdict(ref.win, ref.loss);
      const stored = c.state === "won" ? "win" : c.state === "lost" ? "loss" : "open";
      let ok = local === chain && chain === refV && (c.state === "expired" ? local === "open" : local === stored);
      let score: Chip["score"];
      if (c.state === "won") { // the score chip: reward / risk in R, a NAND divider
        const sid = BigInt(ctx.net.scoreChipId);
        await ctx.ch.loadCircuit(ctx.net.processor, sid, R);
        const sc = R.get(ctx.net.processor, sid), si = scoreInput(c.long, BigInt(c.entry), BigInt(c.target), BigInt(c.stop));
        const s0 = performance.now();
        const bits = R.run(sc.net, QB, si);
        const sms = performance.now() - s0;
        const sl = bits.reduce((a, b, i) => a + (b ? 1 << i : 0), 0);
        const so = await ctx.ch.chipEval(pack(si), sid), sch = so[0] | ((so[1] & 0x03) << 8);
        const sr = referencePoints(c.long, BigInt(c.entry), BigInt(c.target), BigInt(c.stop));
        score = { gates: R.flatGates(sc.net), ms: Math.max(1, Math.round(sms)), local: sl, chain: sch, ref: sr, stored: c.points };
        ok = ok && sl === sch && sch === sr && (sr === c.points || c.points === -2147483648);
      }
      setChip({ state: ok ? "ok" : "bad", gates: R.flatGates(top.net), ms: Math.max(1, Math.round(ms)), local, chain, stored: c.state, ref: refV, score });
    } catch (e: any) { setChip({ state: "bad" }); setMsg(e.shortMessage ?? e.message); }
  }

  return (
    <main class="wrap">
      <div class="row" style="margin-bottom:12px"><a class="faint" href={`#/c/${c.caller}`}>← {who?.handle ?? short(c.caller)}</a></div>
      <div class="split">
        <div>
          <div class="receipt">
            <div class="rh">RECEIPTS</div>
            <div class="rs">X LAYER · CALL #{String(c.id).padStart(4, "0")}</div>
            <span class={`stamp ${c.state}`}>{c.state === "revealed" ? "OPEN" : c.state.toUpperCase()}</span>
            <hr />
            <div class="rl"><span>caller</span><span>{who?.handle ?? short(c.caller, 4)}</span></div>
            <div class="rl"><span>sealed</span><span>block {c.sealBlock.toLocaleString()}</span></div>
            <div class="rl"><span>at</span><span>{fmtTime(c.sealedAt)}</span></div>
            <div class="rl"><span>public at</span><span>round {c.revealRound.toLocaleString()}</span></div>
            <hr />
            {known ? (<>
              <div class="big">{known.long ? "LONG" : "SHORT"} {tk?.symbol}</div>
              <div class="rl"><span>entry (tape)</span><span>{entry ? price(entry, tk) : "…"}</span></div>
              <div class="rl"><span>target</span><span>{price(known.target, tk)}{entry ? ` (${fmtPct(pct(entry, known.target))})` : ""}</span></div>
              <div class="rl"><span>stop</span><span>{price(known.stop, tk)}{entry ? ` (${fmtPct(pct(entry, known.stop))})` : ""}</span></div>
              <div class="rl"><span>window</span><span>{horizonText(known.horizon)}</span></div>
              {body?.note && <div class="quote">“{body.note}”</div>}
            </>) : (<>
              <div class="big"><span class="redact">LONG OKB</span></div>
              {["entry", "target", "stop", "window"].map((k) => <div class="rl"><span>{k}</span><span class="redact">000.00</span></div>)}
            </>)}
            <hr />
            {ended || c.state === "revealed" ? (<>
              <div class="rl"><span>high / low</span><span>{price(c.hi, tk)} / {price(c.lo, tk)}</span></div>
              <div class="rl"><span>ruling</span><span>{c.state === "revealed" ? "open" : c.state}</span></div>
              {ended && <div class="rl"><span>score</span><span>{fmtR(c.points)}</span></div>}
            </>) : <div class="rl"><span>commitment</span><span>{short(c.commitment, 8)}</span></div>}
            <div class="bar" />
          </div>
          {opened && c.state === "sealed" && <div class="note ok small" style="max-width:400px">{opened.how === "mine" ? "Your call. Only you and your subscribers can read it until the round." : opened.how === "subscriber" ? "You're reading this as a subscriber, before the public." : "Opened in your browser with drand's signature for the round. The keeper will publish it on chain shortly."}</div>}
        </div>

        <div class="col" style="gap:16px">
          <div class="row"><Pill s={c.state} />{known && <Dir long={known.long} />}<span class="faint">Call #{c.id} by <a href={`#/c/${c.caller}`}>{who?.handle ?? short(c.caller)}</a></span><span class="spacer" /><a class="btn sm" target="_blank" rel="noopener" href={shareUrl(c, who?.handle, tk?.symbol, known?.long)}>Share receipt</a></div>

          {c.state === "sealed" && now < pub && (
            <div class="card pad">
              <div class="faint">Public in</div>
              <div class="countdown">{fmtDur(pub - now)}</div>
              <div class="faint">at {fmtTime(pub)}, when drand signs round {c.revealRound.toLocaleString()}</div>
              <div class="row" style="margin-top:14px">
                {!opened && <button class="btn seal" onClick={readAsSubscriber} disabled={!blob}>Read it now as a subscriber</button>}
                <button class="btn" onClick={tryEarly} disabled={!blob}>Try to open it early</button>
              </div>
              {early && <div class="note warn" style="margin-top:12px">{early}</div>}
            </div>
          )}

          {(c.state === "revealed" || ended) && known && (
            <div class="card pad">
              <div class="row" style="margin-bottom:8px"><b>Price on the tape since the seal</b><span class="spacer" /><span class="faint">{c.state === "revealed" ? `window ends ${fmtTime(c.sealedAt + c.horizon)}` : `ruled ${fmtTime(c.resolvedAt)}`}</span></div>
              {tape.length ? <TapeChart c={c} points={tape} t={tk} /> : <div class="faint">The keeper's price history is not available right now. The high and low the chip used are on the receipt, read from the contract.</div>}
            </div>
          )}

          <div class="card pad">
            <b>Why you can trust this receipt</b>
            <Proof state="ok" title={<>Sealed in block {c.sealBlock.toLocaleString()}, before anyone could see it</>}>
              Commitment <code>{short(c.commitment, 10)}</code>{blob && <> · tx {ctx.net.explorer ? <a href={`${ctx.net.explorer}/tx/${blob.tx}`} target="_blank" rel="noopener">{short(blob.tx)}</a> : short(blob.tx)}</>}. The call can't be edited: any change breaks this hash. It can't be deleted: it is in X Layer's history.
            </Proof>
            <Proof state={c.state === "sealed" && now < pub ? "wait" : "ok"} title={<>Time-locked to drand round {c.revealRound.toLocaleString()}</>}>
              It opens at {fmtTime(pub)} whether the caller likes the market or not. A call nobody can open by then counts as a loss.
            </Proof>
            <Proof state={entrySnap ? "ok" : "run"} title="Entry price from the tape, not typed by the caller">
              {entrySnap && <>Snapshot #{entrySnap.s}: {entrySnap.source === "0" ? "simulated prices on this local chain" : <>read from X Layer mainnet pools at block {ctx.net.priceExplorer ? <a href={`${ctx.net.priceExplorer}/block/${entrySnap.source}`} target="_blank" rel="noopener">{Number(entrySnap.source).toLocaleString()}</a> : entrySnap.source}. Anyone can re-read that block.</>}</>}
            </Proof>
            {(c.state === "revealed" || ended) && (
              <Proof state={chip.state === "ok" ? "ok" : chip.state === "bad" ? "bad" : chip.state === "run" ? "run" : "wait"} title={`Ruled and scored by TapeOut chips #${ctx.net.chipId} and #${ctx.net.scoreChipId}`}>
                {c.state === "forfeited" ? "Never opened, so it counts as a loss. No chip needed." : <>
                  The contract hands the window's high and low, the target and the stop to the chip, a public NAND circuit on <code style="white-space:nowrap">{short(ctx.net.processor)}</code>.
                  {chip.state === "idle" && <div style="margin-top:8px"><button class="btn sm seal" onClick={rerun}>Re-run the chip in my browser</button></div>}
                  {chip.state === "run" && <div style="margin-top:8px"><span class="spin" /> Downloading every gate from X Layer…</div>}
                  {chip.local && <div style="margin-top:8px" class="mono chipout">
                    your browser: {chip.local} ({chip.gates?.toLocaleString()} gates, {chip.ms} ms)<br />
                    chain eval(): {chip.chain}<br />
                    plain-code reference: {chip.ref}<br />
                    recorded: {chip.stored}
                    {chip.score && <><br /><br />score chip ({chip.score.gates.toLocaleString()} gates, a NAND divider, {chip.score.ms} ms):<br />
                    your browser {fmtR(chip.score.local)} · chain {fmtR(chip.score.chain)} · reference {fmtR(chip.score.ref)} · recorded {fmtR(chip.score.stored)}</>}
                  </div>}
                </>}
              </Proof>
            )}
          </div>
          {msg && <div class="note err">{msg}</div>}
        </div>
      </div>
    </main>
  );
}
