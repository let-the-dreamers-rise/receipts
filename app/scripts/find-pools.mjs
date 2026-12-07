// Finds the X Layer mainnet DEX pools Receipts reads prices from, and checks each one on chain. Read-only, free,
// no dependencies: node 18+.   node find-pools.mjs [--rpc https://rpc.xlayer.tech] [--out pools.xlayer.json]
// 1. GeckoTerminal lists the most liquid X Layer pools (public API, no key).
// 2. For each asset we want, keep the deepest pool against a USD stablecoin.
// 3. On chain: read token0/token1/decimals, the pool price at one block (TWAP if the pool keeps history),
//    and check it is within 3% of GeckoTerminal's price. Only pools that pass are written out.
import { writeFileSync } from "node:fs";
const args = process.argv.slice(2), opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const RPC = opt("--rpc", "https://rpc.xlayer.tech"), OUT = opt("--out", "pools.xlayer.json");
const WANT = ["BTC", "ETH", "OKB", "SOL", "XRP", "DOGE", "PEPE", "SUI", "TON", "LINK"]; // asset symbols to look for, best effort
const STABLE = /^(USDT|USDC|USDT0|USD₮0|USDG|DAI|USDE)$/i;
const GT = "https://api.geckoterminal.com/api/v2";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function gt(path) { for (let i = 0; i < 8; i++) { const r = await fetch(GT + path, { headers: { accept: "application/json" } }); if (r.ok) return r.json(); await sleep(r.status === 429 ? 20000 : 2500); } throw new Error("geckoterminal " + path); }
let rid = 0;
async function rpc(method, params) { const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: ++rid, method, params }) }); const j = await r.json(); if (j.error) throw new Error(j.error.message); return j.result; }
const call = (to, data, block = "latest") => rpc("eth_call", [{ to, data }, block]);
const word = (h, i) => h.slice(2 + 64 * i, 66 + 64 * i);
const addr = (h) => "0x" + word(h, 0).slice(24);
const u = (h, i = 0) => BigInt("0x" + word(h, i));
const s24 = (x) => { x = Number(x & 0xffffffn); return x >= 0x800000 ? x - 0x1000000 : x; };
const s56 = (x) => { x &= (1n << 56n) - 1n; return x >= 1n << 55n ? x - (1n << 56n) : x; };
async function sym(t) { try { const h = await call(t, "0x95d89b41"); const len = Number(u(h, 1)); return Buffer.from(h.slice(130, 130 + len * 2), "hex").toString(); } catch { return "?"; } }

// 1. which GeckoTerminal network is X Layer?
const nets = [];
for (let p = 1; p <= 10; p++) { const j = await gt(`/networks?page=${p}`); nets.push(...j.data); if (!j.links?.next) break; }
const net = nets.find((n) => /x\s*layer/i.test(n.attributes.name)) ?? nets.find((n) => /xlayer|x-layer/.test(n.id));
if (!net) throw new Error("X Layer not found on GeckoTerminal");
console.log("network:", net.id, net.attributes.name);
// 2. top pools
const pools = [];
for (let p = 1; p <= 10; p++) { const j = await gt(`/networks/${net.id}/pools?page=${p}&include=base_token,quote_token,dex`); pools.push(...j.data.map((d) => ({ ...d, inc: j.included }))); await sleep(1200); if (j.data.length < 20) break; }
const tok = (inc, id) => inc.find((x) => x.id === id)?.attributes;
const best = new Map();
for (const p of pools) {
  const a = p.attributes, b = tok(p.inc, p.relationships.base_token.data.id), q = tok(p.inc, p.relationships.quote_token.data.id);
  if (!b || !q) continue;
  let asset, stable, usd;
  if (STABLE.test(q.symbol) && !STABLE.test(b.symbol)) { asset = b; stable = q; usd = Number(a.base_token_price_usd); }
  else if (STABLE.test(b.symbol) && !STABLE.test(q.symbol)) { asset = q; stable = b; usd = Number(a.quote_token_price_usd); }
  else continue;
  const name = asset.symbol.replace(/^(W|X|x|w)(?=BTC|ETH|OKB|SOL)/, "").toUpperCase();
  if (!WANT.includes(name)) continue;
  const liq = Number(a.reserve_in_usd);
  const dex = p.relationships.dex?.data?.id ?? "";
  if (!best.has(name) || best.get(name).liq < liq) best.set(name, { name, pool: a.address, liq, usd, asset: asset.address, assetSym: asset.symbol, stableSym: stable.symbol, dex, vol: Number(a.volume_usd?.h24 ?? 0) });
}
console.log("candidates:", [...best.values()].map((b) => `${b.name} ${b.assetSym}/${b.stableSym} $${Math.round(b.liq).toLocaleString()} on ${b.dex}`).join("; "));
// 3. check on chain
const head = await rpc("eth_blockNumber", []);
const out = [];
for (const b of best.values()) {
  try {
    const t0 = addr(await call(b.pool, "0x0dfe1681")), t1 = addr(await call(b.pool, "0xd21220a7"));
    const d0 = Number(u(await call(t0, "0x313ce567"))), d1 = Number(u(await call(t1, "0x313ce567")));
    const assetIs = t0.toLowerCase() === b.asset.toLowerCase() ? 0 : 1;
    let kind = "v3", tick, how;
    try { const r = await call(b.pool, "0x3850c7bd", head); tick = s24(u(r, 1)); } // slot0
    catch { try { const r = await call(b.pool, "0xe76c01e4", head); tick = s24(u(r, 1)); kind = "algebra"; } catch { kind = "v2"; } } // globalState
    let price0;
    if (kind === "v2") { const r = await call(b.pool, "0x0902f1ac", head); price0 = (Number(u(r, 1)) / 10 ** d1) / (Number(u(r, 0)) / 10 ** d0); how = "reserves"; }
    else {
      how = "spot";
      if (kind === "v3") try { // observe([60, 0])
        const r = await call(b.pool, "0x883bdbfd" + (32).toString(16).padStart(64, "0") + "0000000000000000000000000000000000000000000000000000000000000002" + (60).toString(16).padStart(64, "0") + "0".padStart(64, "0"), head);
        const off = Number(u(r, 0)) / 32, c0 = s56(u(r, off + 1)), c1 = s56(u(r, off + 2)); tick = Number(c1 - c0) / 60; how = "60s twap";
      } catch {}
      price0 = Math.pow(1.0001, tick) * Math.pow(10, d0 - d1);
    }
    const usd = assetIs === 0 ? price0 : 1 / price0;
    const diff = Math.abs(usd - b.usd) / b.usd;
    const decimals = Math.max(0, Math.min(9, Math.floor(Math.log10((2 ** 32 - 1) / (usd * 20))))); // room for a 20x move
    const ok = diff < 0.03;
    console.log(`${ok ? "✓" : "✗"} ${b.name}: ${b.pool} ${kind} ${how} ${usd.toPrecision(6)} vs gecko ${b.usd.toPrecision(6)} (${(diff * 100).toFixed(2)}%) liq $${Math.round(b.liq).toLocaleString()} decimals ${decimals}`);
    if (ok) out.push({ symbol: b.name, decimals, pool: b.pool, kind: kind === "algebra" ? "algebra" : kind, asset: assetIs, dec0: d0, dec1: d1, twap: how === "60s twap" ? 60 : 0, liquidityUsd: Math.round(b.liq), dex: b.dex, checkedAtBlock: Number(head) });
  } catch (e) { console.log(`✗ ${b.name}: ${b.pool} ${e.message}`); }
}
out.sort((a, b) => WANT.indexOf(a.symbol) - WANT.indexOf(b.symbol));
writeFileSync(OUT, JSON.stringify(out, null, 1));
console.log(`\n${out.length} pools written to ${OUT} (block ${Number(head)})`);
console.log(JSON.stringify(out));
