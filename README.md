# Receipts

**Crypto calls you can't delete, edit or cherry-pick.**

Callers seal every call on X Layer before the market moves. Paying subscribers read it instantly. Everyone else reads it when a public drand time-lock opens. A TapeOut chip that anyone can re-run scores it against prices read from X Layer's own DEX pools.

## Judging criteria at a glance

| Criterion | Where Receipts answers it |
|---|---|
| **User Value and Commercial Potential** | Target users are crypto callers who sell calls on Telegram, X and Discord, and the followers who pay them. They are reached through the callers' own channels, via the Telegram bot and the Sealed Call Challenge. Revenue is a 10% take on every USDT subscription, settled on chain, with 90% going to the caller. Users keep paying because a record that can't be faked compounds. See [The problem](#the-problem) and [The business](#the-business). |
| **Innovation** | Calls are sealed before the move, time-locked to drand, and wrapped to subscriber keys. Two NAND circuits rule and score every call. No price is ever typed in. A TAP draft standard is in [`docs/TAP-draft-verifiable-rulings.md`](docs/TAP-draft-verifiable-rulings.md). |
| **Ecosystem Integration** | Two TapeOut circuits (1,176 and 8,145 gates) and five tape-outs. `eval()` runs on every settlement, and every page re-runs the circuits in the browser. A mainnet-fork proof uses the real TapeOut factory. Prices come from X Layer DEX pools, and USDT payouts happen on X Layer. See [How it uses TapeOut](#how-it-uses-tapeout). |
| **Product Readiness and UX** | A full app with nine pages, a Telegram bot and browser alerts. It has 31 Foundry tests, conformance vectors, an end-to-end script, and test wallets that top themselves up. See [The app, page by page](#the-app-page-by-page). |
| **Demo Video** | 2:16 long, covering the problem, sealing, the time-lock, both circuits, the leaderboard, the business, the bot and the prices. The transcript is in [`docs/video-transcript.md`](docs/video-transcript.md). |

## The problem

Crypto Twitter and Telegram run on "trust my calls", and nobody can check them.

- Losing calls get deleted, and winning screenshots get edited.
- A Coinwire study found that 76% of crypto influencers on X had promoted memecoins that later went to zero.
- Paid alpha groups charge $1,000 and more, with no proof of skill.

Followers can't tell skill from survivorship. Callers who really are good can't prove it either.

## What Receipts does

1. **Seal.** The caller picks a token, long or short, a target, a stop, a window and an optional thesis.
   - The browser encrypts the call and posts only a hash on X Layer.
   - That block is the timestamp: the call existed before the move.
2. **Subscribers first.** In the same transaction, the call's key is wrapped to each paying subscriber's X25519 key. Subscribers pay in USDT; 90% goes to the caller at once and 10% to Receipts.
3. **Public at a drand round.**
   - The call is time-locked (tlock) to a future drand quicknet round. When drand signs that round, anyone can open the call. Before that, nobody can, not even the caller or Receipts.
   - The keeper reveals it on chain. Anyone else can too.
   - A call that nobody can open counts as a loss, so callers can't hide the bad ones.
4. **Entry from the tape.**
   - Prices come from X Layer mainnet Uniswap v3 pools (BTC, ETH, OKB and SOL, each against a USD stablecoin) as a 60-second TWAP, so one trade or flash loan can't move them much.
   - **Trustless mode (mainnet).** `PoolTape.sol` reads the pools' `observe()` on chain and turns the TWAP tick into a price with its own fixed-point math. Once `setPoolTape` is called, the switch can't be undone. From then on, nobody can post a price, not the keeper and not the admin. Anyone can call `pullSnapshot()`, at most every 30 seconds.
   - **Keeper mode (testnet, where the pools don't exist).** A keeper reads the same pools off chain and posts every snapshot together with the mainnet block it read, so anyone can re-read that block and check.
   - `scripts/tape-check.ts` runs `PoolTape.read()` against the real mainnet pools as a deployless `eth_call`, so nothing is deployed or spent. It checks that the contract's price matches the keeper's math to within 0.05%. **Run on Dec 7, 2026 against X Layer mainnet: passed, worst deviation 0.007%** (output in `app/deploy/tape-check.json` after the run).
   - The call's entry price is the snapshot taken when the call was sealed. Callers never type a price.
5. **Ruled by a public chip.**
   - The contract hands the TapeOut chip four numbers: the window's high and low, the target and the stop. The chip says win, loss or open.
   - Each call page downloads every gate from X Layer and re-runs the chip in the browser. That result must match the chain's `eval()` and the plain-code reference.
6. **Scored in R, by a second chip.**
   - A win earns its reward-to-risk ratio, capped at 10R. A loss or an unopened call costs 1R.
   - So easy targets with wide stops don't pay: a call that risks 10% to make 1% earns only 0.1R.
   - The ratio is computed by a score chip on TapeOut: a NAND long divider that anyone can re-run, just like the ruling.

## How it uses TapeOut

| | |
|---|---|
| Ruling chip | Four REF'd 32-bit `>=` cells (290 NAND each) plus 16 NAND of selection logic, 1,176 gates flat. 130 in (valid, long, high, low, target, stop), 2 out (win, not-loss) |
| Score chip | A restoring divider: two 32-bit subtract cells for reward and risk, ten REFs to one 33-bit subtract-and-select cell (597 NAND), and `>=` cells for the 10R cap. 8,145 gates flat. 97 in (long, entry, target, stop), 10 out (points in 1/64 R) |
| Cells | 5 tape-outs: `ge32`, `sub32`, `sub33`, the ruling chip and the score chip. Both chips are built from REFs to the cells, the way TAP-02 intends |
| Called from | `Receipts.rule()` → `eval()` on every `resolve()`; `Receipts.winPoints()` → `eval()` on every win. If a win's score doesn't fit in the same transaction, the win stands and anyone can send `score(id)` |
| Checked | Both chips match the plain-code reference: the score chip on 6,000 random calls offline, both chips on fixed cases at every deploy, and the fork proof below adds 500 ruling and 100 score checks against the real processor |
| Re-run by users | Each call page fetches the netlist and REFs from chain and runs them in the browser |
| Mainnet proof | `app/scripts/fork-proof.ts` tapes the chip out on the **real** TapeOut factory (`0x1f09daef…0761`) on an X Layer mainnet fork. It checks `eval()` on 500 random calls against the reference, deploys `Receipts.sol` against that processor, and rules a call on prices from the real pools. It runs free in CI. |
| Testnet | TapeOut has no code on X Layer testnet, so the testnet deployment uses a TAP-02 stand-in processor (same netlist format, REF and `eval`) |

Processor address and circuit IDs: TapeOut has no processor on X Layer testnet, so the testnet build uses a TAP-02 stand-in. The mainnet fork proof uses the real factory `0x1f09daefa827f02cbb40967cc91b259763760761`, and `deploy-mainnet.ts` tapes both circuits out on mainnet.

## The app, page by page

| Page | Who it's for | What you do there |
|---|---|---|
| **Leaderboard** (`#/`) | Everyone | Callers ranked by R, with win rate, open calls and price. The live price tape and the newest calls. |
| **Explore** (`#/calls`) | Everyone | Every call ever sealed. Search by caller, address or call number, and filter by state, token, side, best or worst R. |
| **Caller profile** (`#/c/…`) | Followers | A caller's record over time and every call they ever made. Subscribe in USDT. |
| **Call receipt** (`#/call/…`) | Everyone | The receipt, the price path since the seal, the four proofs, and a button to re-run both chips in your browser. Share it to X. |
| **Your feed** (`#/feed`) | Subscribers | Every call from the callers you pay for, opened at once with your follower key. Shows how early you are, with browser alerts for new calls. |
| **Caller dashboard** (`#/dashboard`) | Callers | Open and ruled calls, paying subscribers, USDT earned, and your price, which you can change in one transaction. Link a Telegram channel. |
| **Post a call** (`#/post`) | Callers | Join with a handle and price. Seal a call; the R it would earn is shown before you sign. |
| **Wallet** (`#/me`) | Everyone | A one-click test wallet with test funds, or OKX Wallet / MetaMask, plus your follower key and subscriptions. |

**Telegram bot.** Callers link their channel from the dashboard by signing a message (no funds move). The bot then posts:
- a lock card the moment a call is sealed;
- the receipt, WIN or LOST with the R score, once the chip rules it.

Anyone can send `/record @handle` to the bot to see a caller's record. Signal groups already live on Telegram, so this is how the record reaches their audience. The bot runs inside the keeper (`app/server/telegram.ts`), uses long polling, and needs no webhook host. `app/scripts/tg-e2e.cjs` tests the whole flow against a mock Bot API.

## Users, reach, revenue

- **Who uses it.**
  - Callers and KOLs who want a record they can link from their X or Telegram bio and charge for.
  - Followers who already pay for signals and want to pay only for proven ones.
  - Later, exchanges and groups that rank signal providers. This includes OKX's own copy-trading audience.
- **How we reach them.**
  - Start with callers who already post calls publicly. Receipts gives them a verified page and payouts on X Layer.
  - Every receipt is a shareable card that links back. Each call a caller posts advertises Receipts to their followers.
- **Revenue.** 10% of every subscription, settled on chain. Later: verified-caller listings for groups and exchanges, and API access to proven records.
- **Why people pay and keep using it.**
  - Followers pay for time: subscribers see the call before the public does.
  - Callers stay because their record compounds, and leaving means starting from zero.
  - Followers stay because the leaderboard is the only one that can't be faked.

## Repository

```
contracts/   Receipts.sol, PoolTape.sol, TestUSDT, TapeOutStandIn, drand verifier; 31 Foundry tests
app/src/     Preact app: leaderboard, explore, caller pages, feed, caller dashboard, post a call, receipts with in-browser chip re-run
app/src/core call format (commit, tlock, X25519 wraps), chip netlists, price tape, drand
app/server/  keeper: price tape, reveal at the round, forfeit, resolve, index API, testnet drip, Telegram bot
app/scripts/ deploy (local/testnet), local end-to-end, fork proof, pool finder, chip tests
docs/        TAP draft: verifiable rulings for predictions
```

### Run it locally

```
cd contracts && forge test
cd app && npm ci && npx vite build && bash scripts/local-up.sh   # anvil + drand stand-in + keeper + app on :5173/?net=local
npx tsx scripts/scorer.test.ts && npx tsx scripts/call.test.ts
```

Receipts is not investment advice. It records calls; it does not recommend trades.
