// Re-shoots chosen film screens late, once rulings have landed, keeping file names and layout boxes compatible with capture.cjs.
//   BASE=… KEEPER=… CHAIN=1952 CALLER_KEY=… FOLLOWER_KEY=… [RULED_ID=n] [HERO_ID=n] [ONLY=ruled,board] node film/scripts/reshoot.cjs
// Ruled screens use HERO_ID if it won, else RULED_ID, else the best-scoring win.
const { chromium } = require("playwright");
const fs = require("fs");
const BASE = process.env.BASE ?? "https://receipts-xlayer.vercel.app/";
const KEEPER = (process.env.KEEPER ?? "").replace(/\/$/, "");
const CHAIN = process.env.CHAIN ?? "1952";
const OUT = __dirname + "/../public/tex";
const ONLY = (process.env.ONLY ?? "ruled,board").split(",");
const layout = JSON.parse(fs.readFileSync(`${OUT}/layout.json`, "utf8"));
const state = async () => (await fetch(`${KEEPER}/api/state`, { cache: "no-store" })).json();

(async () => {
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const mk = async (key) => {
    const c = await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2, reducedMotion: "reduce", colorScheme: "dark" });
    if (key) await c.addInitScript(([k, id]) => { try { localStorage.setItem(`receipts:key:${id}`, k); } catch {} }, [key, CHAIN]);
    const p = await c.newPage(); p.setDefaultTimeout(90000); p.setDefaultNavigationTimeout(90000);
    p.on("pageerror", (e) => console.log("PAGEERR", e.message));
    return p;
  };
  const go = (p, hash) => p.goto(`${BASE}#${hash}`, { waitUntil: "domcontentloaded" });
  async function shot(p, name, sels, waitSel) {
    if (waitSel) await p.locator(waitSel).first().waitFor({ timeout: 90000 });
    await p.waitForTimeout(3500);
    const info = await p.evaluate((sels) => {
      const boxes = {};
      for (const [k, s] of Object.entries(sels)) { const el = document.querySelector(s); if (!el) continue; const r = el.getBoundingClientRect(); boxes[k] = [r.left + scrollX, r.top + scrollY, r.width, r.height].map(Math.round); }
      return { w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight, boxes };
    }, sels);
    const missing = Object.keys(sels).filter((k) => !info.boxes[k]);
    await p.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
    layout[name] = info; fs.writeFileSync(`${OUT}/layout.json`, JSON.stringify(layout, null, 1));
    console.log("shot", name, info.h, Object.keys(info.boxes).join(","), missing.length ? "MISSING " + missing.join(",") : "");
  }
  const st = await state();
  const caller = process.env.TOP_CALLER;

  if (ONLY.includes("ruled")) {
    const won = st.calls.filter((c) => c.state === "won" && c.points != null);
    const hero = won.find((c) => c.id === Number(process.env.HERO_ID));
    const pick = hero ?? won.find((c) => c.id === Number(process.env.RULED_ID)) ?? won.sort((a, b) => b.points - a.points)[0];
    if (!pick) throw new Error("no won call to show");
    console.log("ruled call", pick.id, pick.state, pick.points, hero ? "(hero)" : "");
    const C = await mk();
    await go(C, `/call/${pick.id}`);
    await shot(C, "ruled-before", { receipt: ".receipt", proof: ".proof", pill: ".pill" }, ".receipt");
    const btn = C.getByText("Re-run the chip in my browser"); if (await btn.count()) { await btn.click(); await C.waitForTimeout(7000); }
    await shot(C, "ruled", { receipt: ".receipt", proof: ".proof", pill: ".pill", chipout: ".chipout" }, ".chipout");
    const F = JSON.parse(fs.readFileSync(`${OUT}/facts.json`, "utf8")); F.ruled = pick; fs.writeFileSync(`${OUT}/facts.json`, JSON.stringify(F, null, 1));
  }

  if (ONLY.includes("board")) {
    const C = await mk(), A = await mk(process.env.CALLER_KEY), B = await mk(process.env.FOLLOWER_KEY);
    await go(C, "/");
    await shot(C, "home", { nav: "nav, .nav", hero: ".hero2", h1: ".hero2 h1", stage: ".stage", rail: ".rail", tape: ".tape", board: ".card.tscroll", feed: ".feed", bento: ".bento", cta: ".cta-band", footer: "footer" }, ".card.tscroll");
    await go(C, `/c/${caller}`);
    await shot(C, "caller", { h1: "h1", stats: ".grid4", chart: ".chart", feed: ".feed" }, ".grid4");
    await go(C, "/calls");
    await shot(C, "explore", { head: ".section-head", filters: ".filters", feed: ".feed" }, ".feed");
    await C.getByRole("button", { name: /Best R/ }).click(); await C.waitForTimeout(800);
    await shot(C, "explore-best", { feed: ".feed" }, ".feed");
    await go(A, "/dashboard");
    await shot(A, "dashboard", { stats: ".grid4", dash: ".dash2" }, ".grid4");
    await go(B, "/feed"); await B.waitForTimeout(2500);
    { const u = B.getByText(/Unlock my calls/); if (await u.count()) { await u.click(); await B.waitForTimeout(4000); } }
    await shot(B, "feed", { head: ".section-head", stats: ".grid4", rows: ".col" }, ".grid4");
  }
  const F = JSON.parse(fs.readFileSync(`${OUT}/facts.json`, "utf8")); const s2 = await state();
  F.callers = s2.callers; F.snap = s2.snaps[s2.snaps.length - 1]; fs.writeFileSync(`${OUT}/facts.json`, JSON.stringify(F, null, 1));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
