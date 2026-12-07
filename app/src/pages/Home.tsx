import type { Ctx } from "../main";
import type { Call, Caller, Token } from "../chain";
import { usePoll, useNow, Avatar, Pill, Dir, price, fmtR, fmtDur, ago, short, usd, horizonText } from "../ui";
import { roundTime } from "../core/drand";
import { useCount } from "../motion";

export function Tape({ ctx }: { ctx: Ctx }) {
  const [snap] = usePoll(async () => { const n = await ctx.ch.snapCount(); return n ? ctx.ch.snap(n, ctx.tokens.length) : null; }, 15_000);
  if (!snap) return null;
  const src = snap.source === "0" ? "simulated prices (local)" : <>X Layer mainnet block {ctx.net.priceExplorer ? <a href={`${ctx.net.priceExplorer}/block/${snap.source}`} target="_blank" rel="noopener">{Number(snap.source).toLocaleString()}</a> : snap.source}</>;
  const items = (k: string) => [<span class="live" key={k + "l"}>TAPE #{snap.s}</span>, ...ctx.tokens.map((t, i) => <span key={k + i}><b>{t.symbol}</b> {price(snap.prices[i], t)}</span>), <span key={k + "s"}>{ago(snap.at)} · {src}</span>];
  return (
    <div class="tape" aria-label="Price tape"><div class="tape-run mono">{items("a")}{items("b")}{items("c")}{items("d")}</div></div>
  );
}

export function CallCard({ ctx, c, who, i = 0 }: { ctx: Ctx; c: Call; who?: Caller; i?: number }) {
  const now = useNow();
  const t: Token | undefined = ctx.tokens[c.token];
  const pub = roundTime(c.revealRound, ctx.net.drand);
  return (
    <a class="card callcard glow" href={`#/call/${c.id}`} data-reveal style={`--d:${Math.min(i, 6) * 60}ms`}>
      <div class="line">
        <div class="row" style="gap:8px"><Avatar a={c.caller} handle={who?.handle} /><b>{who?.handle ?? short(c.caller, 4)}</b></div>
        <Pill s={c.state} />
      </div>
      {c.state === "sealed" ? (
        <div class="line"><span class="lock">▮▮▮▮ sealed</span><span class="faint">{now < pub ? `public in ${fmtDur(pub - now)}` : "opening…"}</span></div>
      ) : (
        <div class="line">
          <span><Dir long={c.long} /> <b>{t?.symbol}</b> <span class="muted mono">@ {price(c.entry, t)}</span></span>
          <span class="mono small">{c.state === "won" || c.state === "lost" || c.state === "forfeited" ? <span class={c.points >= 0 ? "pos" : "neg"}>{fmtR(c.points)}</span> : `${horizonText(c.horizon)}`}</span>
        </div>
      )}
      <div class="faint">#{c.id} · sealed {ago(c.sealedAt)}</div>
    </a>
  );
}

export function Home({ ctx }: { ctx: Ctx }) {
  const [data, err] = usePoll(async () => {
    const [callers, calls] = await Promise.all([ctx.ch.callers(), ctx.ch.calls()]);
    return { callers, calls };
  }, 12_000);
  const by = new Map((data?.callers ?? []).map((c) => [c.address.toLowerCase(), c]));
  const board = (data?.callers ?? []).slice().sort((a, b) => b.score - a.score || b.wins - a.wins);
  const open = (a: string) => (data?.calls ?? []).filter((c) => c.caller.toLowerCase() === a.toLowerCase() && (c.state === "sealed" || c.state === "revealed")).length;
  const recent = (data?.calls ?? []).slice().reverse().slice(0, 9);
  const settled = (data?.calls ?? []).filter((c) => ["won", "lost", "forfeited", "expired"].includes(c.state)).length;
  const nCallers = useCount(data?.callers.length), nCalls = useCount(data?.calls.length), nRuled = useCount(data ? settled : undefined);
  return (<>
    <main class="wrap" style="padding-top:8px">
      <section class="hero2">
        <div class="guides" />
        <div data-reveal>
          <a class="badge" href="#/how"><b>New</b>Ruled and scored by two TapeOut chips <span class="arr">→</span></a>
          <h1>Callers delete the calls that lost. They <em>can't</em> delete a receipt.</h1>
          <p class="lede">Every call is sealed on X Layer before the market moves, opened by a public time-lock, and ruled by a chip anyone can re-run. Wins and losses stay on the record.</p>
          <div class="row" style="gap:10px"><a class="btn seal big" href="#/post">Post a sealed call <span class="arr">→</span></a><a class="btn big" href="#/how">How it works</a></div>
        </div>
        <div class="stage" data-reveal style="--d:150ms"><Showdown /></div>
        <div class="rail" data-reveal style="--d:300ms">
          <div><div class="v">{data ? nCalls : "–"}</div><div class="l">Calls sealed<br />before the move</div></div>
          <div><div class="v">{data ? nRuled : "–"}</div><div class="l">Ruled by the<br />TapeOut chip</div></div>
          <div><div class="v">{data ? nCallers : "–"}</div><div class="l">Callers on<br />the record</div></div>
          <div><div class="v">0</div><div class="l">Calls deleted,<br />ever</div></div>
        </div>
      </section>
    </main>
    <Tape ctx={ctx} />
    <main class="wrap" style="padding-top:0">
      <div class="section-head" style="margin-top:84px" data-reveal><div><div class="kicker">Leaderboard</div><h2 style="margin-top:12px">Ranked by <em>R</em>, not by followers.</h2></div><p>A win earns its reward-to-risk, capped at 10R. A loss costs 1R, and so does a call nobody could open. Easy targets with wide stops don’t pay.</p></div>
      <div class="card tscroll" data-reveal>
        {err && !data && <div class="empty">Could not read the chain: {err}</div>}
        {!data && !err && <div class="empty"><span class="spin" /></div>}
        {data && board.length === 0 && <div class="empty">No callers yet. <a href="#/post">Be the first.</a></div>}
        {data && board.length > 0 && (
          <table class="t">
            <thead><tr><th></th><th>Caller</th><th class="num">Score</th><th class="num">Win rate</th><th class="num">W / L</th><th class="num">Calls</th><th class="num">Open</th><th class="num">Early access</th></tr></thead>
            <tbody>{board.map((c, i) => {
              const decided = c.wins + c.losses;
              return (
                <tr class="link" onClick={() => (location.hash = `#/c/${c.address}`)}>
                  <td class="rank">{i + 1}</td>
                  <td><div class="who"><Avatar a={c.address} handle={c.handle} /><div><b>{c.handle}</b><div class="faint mono">{short(c.address, 4)}</div></div></div></td>
                  <td class={`num ${c.score >= 0 ? "pos" : "neg"}`}>{fmtR(c.score)}</td>
                  <td class="num">{decided ? `${Math.round((c.wins / decided) * 100)}%` : "–"}</td>
                  <td class="num">{c.wins} / {c.losses}</td>
                  <td class="num">{c.calls}</td>
                  <td class="num">{open(c.address)}</td>
                  <td class="num">{c.price30d ? `${usd(c.price30d)}/mo` : "free"}</td>
                </tr>
              );
            })}</tbody>
          </table>
        )}
      </div>
      <div class="section-head" style="margin-top:84px" data-reveal><div><div class="kicker">Live</div><h2 style="margin-top:12px">Latest calls</h2></div><p>A sealed call shows only a lock until its round. Subscribers read it straight away.</p></div>
      {data && recent.length === 0 && <div class="card empty">No calls yet.</div>}
      <div class="feed">{recent.map((c, i) => <CallCard ctx={ctx} c={c} who={by.get(c.caller.toLowerCase())} i={i} />)}</div>
      <Proofs />
      <section class="cta-band" data-reveal>
        <div class="kicker">For callers</div>
        <h2>Your calls, <em>on the record.</em> Charge for the ones that hold up.</h2>
        <p>Seal a call in under a minute. Subscribers read it at once and pay you in USDT on X Layer. Everyone else reads it when the time-lock opens.</p>
        <div class="row"><a class="btn seal big" href="#/post">Post your first call <span class="arr">→</span></a><a class="btn big" href="#/me">Set up a wallet</a></div>
      </section>
    </main>
  </>);
}

/** The first ten seconds: the same losing call, as a post (deleted) and as a receipt (kept). Loops; static if reduced motion. */
function Showdown() {
  return (
    <div class="showdown" aria-label="Illustration: a losing call as a post gets deleted; as a sealed receipt it stays on the record">
      <div class="sd-col">
        <div class="sd-label">A post</div>
        <div class="post">
          <div class="post-live">
            <div class="row" style="gap:8px"><span class="pav" /><b>anon_caller</b><span class="faint">· 9:02 AM</span></div>
            <p>LONG $OKB here. Target 118, easy. Trust me 🚀</p>
          </div>
          <div class="post-gone">This post has been deleted.</div>
        </div>
        <div class="sd-note">Price fell. The post is gone, so is the loss.</div>
      </div>
      <div class="sd-col">
        <div class="sd-label">A receipt</div>
        <div class="receipt mini">
          <div class="rh">RECEIPTS</div>
          <div class="rs">sealed · X Layer</div>
          <span class="stamp sealed sd-sealed">SEALED</span>
          <span class="stamp lost sd-lost">LOST</span>
          <hr />
          <div class="big"><span class="swap"><span class="sd-hide">▮▮▮▮ ▮▮▮</span><span class="sd-show">LONG OKB</span></span></div>
          <div class="rl"><span>target</span><span class="swap"><span class="sd-hide">▮▮▮▮</span><span class="sd-show">118.0</span></span></div>
          <div class="rl"><span>stop</span><span class="swap"><span class="sd-hide">▮▮▮▮</span><span class="sd-show">109.6</span></span></div>
          <div class="rl"><span>ruled by</span><span>TapeOut chip</span></div>
          <div class="rl"><span>score</span><span><span class="swap"><span class="sd-hide">…</span><span class="sd-show ink-neg">−1.00R</span></span></span></div>
        </div>
        <div class="sd-note">Same call. Still here, counted.</div>
      </div>
      <div class="sd-tick mono"><span>OKB</span> <span class="swap"><span class="sd-p1">112.40</span><span class="sd-p2 neg">108.95 ▼</span></span></div>
    </div>
  );
}

/** Three locks, each with a small live picture: the seal, the time-lock, the chip. */
function Proofs() {
  const gates = Array.from({ length: 96 }, (_, k) => <i style={`--k:${(k * 7) % 96}`} />);
  return (
    <section class="section">
      <div class="section-head" data-reveal><div><div class="kicker">Why it can't be faked</div><h2 style="margin-top:12px">Three locks on every call. <em>None of them are ours.</em></h2></div>
        <p>Receipts can't edit a call, open one early or change a ruling. X Layer, drand and a public TapeOut chip do that work.</p></div>
      <div class="bento">
        <div class="card tile glow" data-reveal>
          <div class="n">01 · SEALED</div><h3>A fingerprint before the move</h3>
          <p>The browser encrypts the call and posts only its hash on X Layer. That block is the timestamp.</p>
          <div class="viz"><div class="hashbox">keccak256(<b>caller</b>, token, long, target, stop, horizon, salt)<br /><b>0x9f3c…e41a</b> · block 4,812,330</div></div>
        </div>
        <div class="card tile glow" data-reveal style="--d:100ms">
          <div class="n">02 · TIME-LOCKED</div><h3>Opens at a drand round</h3>
          <p>Nobody can open it before the round, not the caller and not us. Subscribers get the key at once.</p>
          <div class="viz"><svg class="dial" viewBox="0 0 140 140" aria-hidden="true"><circle cx="70" cy="70" r="60" fill="none" stroke="var(--line2)" stroke-width="2" /><circle class="arc" cx="70" cy="70" r="60" fill="none" stroke-width="3" transform="rotate(-90 70 70)" /><text class="lockt" x="70" y="66" text-anchor="middle">ROUND</text><text class="lockt" x="70" y="84" text-anchor="middle">34,512,000</text></svg></div>
        </div>
        <div class="card tile glow" data-reveal style="--d:200ms">
          <div class="n">03 · RULED</div><h3>A chip anyone can re-run</h3>
          <p>1,176 NAND gates rule win or loss, and 8,145 more compute the R score. Every gate is public on TapeOut.</p>
          <div class="viz"><div style="width:100%;display:grid;justify-items:center"><div class="gates">{gates}</div><div class="verdict">EVAL → WIN · +2.00R</div></div></div>
        </div>
      </div>
    </section>
  );
}
