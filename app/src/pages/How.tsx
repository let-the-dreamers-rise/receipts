import type { Ctx } from "../main";
import { short } from "../ui";

export function How({ ctx }: { ctx: Ctx }) {
  return (
    <main class="wrap narrow">
      <div class="kicker">How it works</div>
      <h1>A track record that can't lie</h1>
      <p class="lede">Crypto runs on “trust my calls”. Losing calls get deleted, winning screenshots get edited, and paid groups charge for skill nobody can check. Receipts makes every call provable from the moment it's made.</p>
      <div class="steps">
        <div class="card"><b>The caller seals the call</b><span class="muted">Token, long or short, target, stop, window and an optional thesis. The browser encrypts it and posts only a fingerprint (a hash) on X Layer. The block number is the timestamp: the call existed before the market moved.</span></div>
        <div class="card"><b>Subscribers read it at once</b><span class="muted">The call's key is wrapped to each paying subscriber's follower key in the same transaction. They pay in USDT: 90% to the caller instantly, 10% to Receipts.</span></div>
        <div class="card"><b>Everyone else reads it at a drand round</b><span class="muted">The call is time-locked to a future round of drand, the public randomness network run by Cloudflare, Protocol Labs, universities and others. When that round is signed, anyone can open it. Before then, nobody can: not the caller, not Receipts. A call nobody can open counts as a loss, so callers can't hide the bad ones.</span></div>
        <div class="card"><b>The entry price comes from the tape</b><span class="muted">A keeper reads prices from X Layer mainnet DEX pools (a 60-second TWAP where the pool has one) and posts each snapshot with the mainnet block it read. The entry is the snapshot when the call was sealed: no typed-in prices.</span></div>
        <div class="card"><b>A public chip rules it</b><span class="muted">TapeOut chip #{ctx.net.chipId} on <code>{short(ctx.net.processor)}</code> is a NAND circuit: four 32-bit comparators and a little logic. It takes the window's high and low, the target and the stop and says win, loss or open. Anyone can download every gate and re-run it in the browser. If both target and stop were touched between two checks, the stop wins.</span></div>
        <div class="card"><b>The score rewards skill, not easy targets</b><span class="muted">A win scores its reward-to-risk in R (capped at 10R); a loss or an unopened call costs 1R. A call that risks 10% to make 1% earns 0.1R. Every call stays on the caller's page forever.</span></div>
      </div>
      <h2>Who it's for</h2>
      <div class="card pad col">
        <div><b>Callers and KOLs</b> <span class="muted">with real skill get a record they can link from their bio and charge for, paid out on X Layer.</span></div>
        <div><b>Followers</b> <span class="muted">pay for the callers whose numbers hold up, and stop paying the ones whose don't.</span></div>
        <div><b>Groups and exchanges</b> <span class="muted">can rank signal providers on proven records instead of screenshots.</span></div>
      </div>
      <h2>What it doesn't do</h2>
      <div class="card pad muted small">
        It does not give investment advice or execute trades. It can't stop someone running many accounts and promoting only the lucky one; that's why every account shows all of its calls, its age and its call count, and why the score needs many calls to mean much. On testnet, payments use test USDT and the chip runs on a TapeOut-compatible processor; the same chip is checked on the real TapeOut contracts on a mainnet fork.
      </div>
    </main>
  );
}
