// Captures the real Receipts app at 1920x1080 @2x into public/tex, plus layout.json with element boxes (CSS px, page coords).
const { chromium } = require("playwright");
const fs = require("fs");
// Local by default; for the live testnet: BASE=https://receipts-xlayer.vercel.app/ KEEPER=<keeper url> NET=testnet CHAIN=1952
const BASE = process.env.BASE ?? "http://127.0.0.1:5173/?net=local";
const KEEPER = (process.env.KEEPER ?? "http://127.0.0.1:8787").replace(/\/$/, "");
const CHAIN = process.env.CHAIN ?? "31337";
const OUT = __dirname + "/../public/tex";
const CFG = JSON.parse(fs.readFileSync(__dirname + "/../../app/dist/receipts.config.json", "utf8"))[process.env.NET ?? "local"];
const state = async () => (await fetch(`${KEEPER}/api/state`, { cache: "no-store" })).json();
const layout = process.env.FLOW_ONLY && fs.existsSync(OUT + "/layout.json") ? JSON.parse(fs.readFileSync(OUT + "/layout.json", "utf8")) : {};
(async () => {
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const mk = async () => { const c = await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2, reducedMotion: "reduce", colorScheme: "dark" }); const p = await c.newPage(); p.setDefaultNavigationTimeout(90000); p.setDefaultTimeout(90000); const go = p.goto.bind(p); p.goto = (u, o) => go(u, { waitUntil: "domcontentloaded", ...o }); p.on("pageerror", (e) => console.log("PAGEERR", e.message)); p.on("console", (m) => { if (m.type() === "error") console.log("CONSOLE", m.text().slice(0, 300)); }); return p; };
  const A = await mk(), B = await mk(), C = await mk();
  async function shot(p, name, sels = {}) {
    await p.waitForTimeout(600);
    const info = await p.evaluate((sels) => {
      const boxes = {};
      for (const [k, s] of Object.entries(sels)) { const el = document.querySelector(s); if (!el) continue; const r = el.getBoundingClientRect(); boxes[k] = [r.left + scrollX, r.top + scrollY, r.width, r.height].map(Math.round); }
      return { w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight, boxes };
    }, sels);
    await p.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
    layout[name] = info; console.log("shot", name, info.h, Object.keys(info.boxes).join(","));
    fs.writeFileSync(`${OUT}/layout.json`, JSON.stringify(layout, null, 1));
  }
  let TOP = '', RULED_ID = Number(process.env.RULED_ID ?? -1);
  const st0 = await state();
  if (!process.env.FLOW_ONLY) {
  await C.goto(`${BASE}#/`); await C.waitForTimeout(3000);
  await shot(C, "home", { nav: "nav, .nav", hero: ".hero2", h1: ".hero2 h1", stage: ".stage", rail: ".rail", tape: ".tape", board: ".card.tscroll", feed: ".feed", bento: ".bento", cta: ".cta-band", footer: "footer" });
  { let top = process.env.TOP_CALLER; if (!top) { const sc = {}; for (const c of st0.calls) if (c.points != null || c.state === 'lost') sc[c.caller] = (sc[c.caller] ?? 0) + (c.state === 'won' ? c.points : -64); top = Object.entries(sc).sort((a, b) => b[1] - a[1])[0][0]; } console.log('top caller', top); TOP = top; await C.goto(`${BASE}#/c/${top}`); } await C.waitForTimeout(3000);
  await shot(C, "caller", { h1: "h1", stats: ".grid4", chart: ".chart", feed: ".feed" });
  await C.goto(`${BASE}#/how`); await C.waitForTimeout(1000); await shot(C, "how", { h1: "h1" });
  // ruled call with chip re-run
  // a ruled call to show: RULED_ID if given, else this caller's best win, else any win, else any loss
  const st = await state(); const ruledAll = st.calls.filter((c) => ['won', 'lost', 'expired'].includes(c.state));
  const best = ruledAll.find((c) => c.id === RULED_ID) ?? ruledAll.filter((c) => c.state === 'won' && c.caller.toLowerCase() === TOP.toLowerCase()).sort((a, b) => b.points - a.points)[0]
    ?? ruledAll.filter((c) => c.state === 'won').sort((a, b) => b.points - a.points)[0] ?? ruledAll.find((c) => c.state === 'lost') ?? ruledAll[0];
  console.log('ruled call', best.id, best.state, best.points); RULED_ID = best.id;
  await C.goto(`${BASE}#/call/${best.id}`); await C.waitForTimeout(2500);
  await shot(C, "ruled-before", { receipt: ".receipt", proof: ".proof", pill: ".pill" });
  const btn = C.getByText("Re-run the chip in my browser"); if (await btn.count()) { await btn.click(); await C.waitForTimeout(6000); }
  await shot(C, "ruled", { receipt: ".receipt", proof: ".proof", pill: ".pill", chipout: ".chipout" });
  if (process.env.RULED_ONLY) { const F = JSON.parse(fs.readFileSync(`${OUT}/facts.json`, 'utf8')); F.ruled = st.calls.find((c) => c.id === RULED_ID); fs.writeFileSync(`${OUT}/facts.json`, JSON.stringify(F, null, 1)); await b.close(); return; }
  }
  // the caller is a seeded caller with a record (@okb_maxi, seed key 0), so every screen shows the same person
  const CALLER_KEY = process.env.CALLER_KEY ?? "0x92db14e403b83dfe3df233f83dfa3a0d7096f21ca9b0d6d6b8d88b2b4ec1564e";
  await A.context().addInitScript(([k, id]) => { try { localStorage.setItem(`receipts:key:${id}`, k); } catch {} }, [CALLER_KEY, CHAIN]);
  await A.goto(`${BASE}#/me`); await A.waitForTimeout(3000);
  const addrA = (await A.locator("h1").innerText()).trim(); console.log("caller", addrA);
  // follower subscribes
  await B.goto(`${BASE}#/me`); await B.getByText("Create and top up").click();
  await B.getByText("Top up test funds").waitFor({ timeout: 60000 }); await B.waitForTimeout(2500);
  await B.goto(`${BASE}#/c/${addrA}`); await B.waitForTimeout(1500); await B.getByText(/Get calls first/).click(); await B.waitForTimeout(800);
  await shot(B, "subscribe", { modal: ".modal, dialog, .sheet" });
  await B.getByText(/Pay \$\d+/).click(); await B.getByText(/Subscribed for 30 days/).waitFor({ timeout: 150000 }).catch(async (e) => { console.log('MODAL:', await B.locator('.modal').innerText()); throw e; });
  await shot(B, "subscribed", { modal: ".modal, dialog, .sheet" });
  await B.getByText("Done").click();
  // caller seals a call
  await A.goto(`${BASE}#/post`); await A.getByRole("button", { name: "OKB" }).click(); await A.waitForTimeout(500);
  await A.locator("#n").fill("Reclaimed the range high on volume. Looking for continuation."); await A.getByRole("button", { name: "15 min" }).click();
  { const s1 = await state(); const tk = s1.tokens[2], p = s1.snaps[s1.snaps.length - 1].prices[2] / 10 ** tk.decimals;
    await A.locator("#tg").fill((p * 1.006).toFixed(3)); await A.locator("#sp").fill((p * 0.99).toFixed(3)); await A.waitForTimeout(400); }
  await shot(A, "post", { card: ".card.pad.col", seal: ".btn.seal.big", target: "#tg", stop: "#sp", note: "#n", hint: ".hint" });
  await A.getByText("Seal and post").click(); await A.waitForURL(/#\/call\/\d+/, { timeout: 60000 }); await A.waitForTimeout(2500);
  const callUrl = A.url();
  await shot(A, "sealed", { receipt: ".receipt", split: ".split", proof: ".proof" });
  await B.goto(callUrl); await B.waitForTimeout(2500); { const r = B.getByText("Read it now as a subscriber"); if (await r.count()) { await r.click(); await B.waitForTimeout(3500); } } await shot(B, "subscriber", { receipt: ".receipt", big: ".receipt .big" }); const subText = await B.locator(".receipt").innerText();
  await C.goto(callUrl); await C.waitForTimeout(2500); await C.getByText("Try to open it early").click(); await C.waitForTimeout(1000);
  await shot(C, "stranger", { receipt: ".receipt", warn: ".note.warn", countdown: ".countdown" });
  await B.goto(`${BASE}#/feed`); await B.waitForTimeout(1500); { const u = B.getByText(/Unlock my calls/); if (await u.count()) { await u.click(); } } await B.waitForTimeout(4000);
  await shot(B, "feed", { head: ".section-head", stats: ".grid4", rows: ".col" });
  await A.goto(`${BASE}#/dashboard`); await A.waitForTimeout(3500); await shot(A, "dashboard", { stats: ".grid4", dash: ".dash2" });
  await C.goto(`${BASE}#/calls`); await C.waitForTimeout(3500); await shot(C, "explore", { head: ".section-head", filters: ".filters", feed: ".feed" });
  await C.getByRole("button", { name: /Best R/ }).click(); await C.waitForTimeout(800); await shot(C, "explore-best", { feed: ".feed" });
  { const s = await state(); const last = s.calls[s.calls.length - 1]; const won = s.calls.find((c) => c.id === RULED_ID);
    fs.writeFileSync(`${OUT}/facts.json`, JSON.stringify({ subText, sealed: { id: last.id, commitment: last.commitment, block: Number(last.block), revealRound: last.revealRound, tx: last.tx }, ruled: won, snap: s.snaps[s.snaps.length - 1], tokens: s.tokens, callers: s.callers, chipId: CFG.chipId, scoreChipId: CFG.scoreChipId, processor: CFG.processor }, null, 1)); }
  // wait for the followed call itself to be opened and ruled, then shoot its ruled page
  const heroId = Number(callUrl.split("/").pop()); console.log("hero call", heroId);
  // wait until HERO_DEADLINE (ISO time) at most; if the hero call isn't ruled by then, keep the ruled shots taken above
  const until = process.env.HERO_DEADLINE ? Date.parse(process.env.HERO_DEADLINE) : Date.now() + 1600_000;
  let hero; while (Date.now() < until) { const s2 = await state().catch(() => ({ calls: [] })); hero = s2.calls.find((c) => c.id === heroId); if (hero && (hero.state === 'won' && hero.points != null || hero.state === 'lost' || hero.state === 'expired')) break; hero = undefined; await C.waitForTimeout(10000); }
  if (!hero) { console.log("hero call not ruled before the deadline; keeping the earlier ruled shots of call", RULED_ID); await b.close(); return; }
  console.log("hero ruled", hero.state, hero.points);
  await C.goto(callUrl); await C.waitForTimeout(3000);
  await shot(C, "ruled-before", { receipt: ".receipt", proof: ".proof", pill: ".pill" });
  { const btn = C.getByText("Re-run the chip in my browser"); if (await btn.count()) { await btn.click(); await C.waitForTimeout(6000); } }
  await shot(C, "ruled", { receipt: ".receipt", proof: ".proof", pill: ".pill", chipout: ".chipout" });
  { const F = JSON.parse(fs.readFileSync(`${OUT}/facts.json`, 'utf8')); F.ruled = hero; fs.writeFileSync(`${OUT}/facts.json`, JSON.stringify(F, null, 1)); }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
