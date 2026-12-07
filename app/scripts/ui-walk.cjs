// Drives the app on the local chain: caller joins and posts, follower subscribes and reads early, public view, chip re-run.
const { chromium } = require("playwright");
const BASE = process.env.BASE ?? "http://127.0.0.1:5173/?net=local";
const OUT = process.env.OUT ?? "/tmp/claude-0/receipts/shots";
const scale = Number(process.env.SCALE ?? 1);
(async () => {
  const b = await chromium.launch();
  const mk = async () => { const c = await b.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: scale }); const p = await c.newPage(); p.on("pageerror", (e) => console.log("PAGEERR", e.message)); p.on("console", (m) => { if (m.type() === "error") console.log("CONSOLE", m.text().slice(0, 200)); }); return p; };
  const A = await mk(), B = await mk(), C = await mk();
  const shot = (p, n) => p.screenshot({ path: `${OUT}/${n}.png`, fullPage: true });
  // caller wallet + join
  await A.goto(`${BASE}#/me`); await A.getByText("Create and top up").click();
  await A.getByText("Top up test funds").waitFor({ timeout: 60000 }); await A.waitForTimeout(2500);
  const addrA = (await A.locator("h1").innerText()).trim(); console.log("caller", addrA);
  await A.goto(`${BASE}#/post`); await A.locator("#h").fill("@tape_reader"); await A.locator("#f").fill("10");
  await A.getByText("Join as a caller").click();
  await A.getByText("Seal and post").waitFor({ timeout: 60000 }); console.log("joined");
  // follower wallet + subscribe
  await B.goto(`${BASE}#/me`); await B.getByText("Create and top up").click();
  await B.getByText("Top up test funds").waitFor({ timeout: 60000 }); await B.waitForTimeout(2500);
  await B.goto(`${BASE}#/c/${addrA}`); await B.getByText(/Get calls first/).click(); await B.getByText(/Pay \$10/).click();
  await B.getByText(/Subscribed for 30 days/).waitFor({ timeout: 60000 }).catch(async (e) => { await shot(B, "err-sub"); throw e; }); console.log("subscribed"); await shot(B, "03-subscribed");
  await B.getByText("Done").click();
  // caller posts a call public in 1 hour
  await A.goto(`${BASE}#/post`); await A.getByRole("button", { name: "OKB" }).click(); await A.waitForTimeout(500);
  await A.locator("#n").fill("Reclaimed the range high on volume. Looking for continuation."); await A.getByRole("button", { name: "1 hour" }).click();
  await shot(A, "04-post");
  await A.getByText("Seal and post").click(); await A.waitForURL(/#\/call\/\d+/, { timeout: 60000 }); await A.waitForTimeout(2500);
  const callUrl = A.url(); console.log("posted", callUrl);
  { const st = await (await fetch("http://127.0.0.1:8787/api/state")).json(); console.log("subs", JSON.stringify(st.subs.map(s=>[s.caller.slice(0,8),s.follower.slice(0,8),s.until])), "wrap bytes", st.calls.map(c => (c.keyWraps.length - 2) / 2)); }
  console.log("B cached secret:", await B.evaluate(() => Object.keys(localStorage).join(","))); await shot(A, "05-call-caller-view");
  // follower reads it now
  await B.goto(callUrl); await B.waitForTimeout(3000); await shot(B, "06-call-subscriber");
  console.log("subscriber sees:", (await B.locator(".receipt .big").innerText()));
  // stranger: redacted + early open refused
  await C.goto(callUrl); await C.waitForTimeout(2500); await C.getByText("Try to open it early").click(); await C.waitForTimeout(800); await shot(C, "07-call-public-sealed");
  console.log("stranger:", await C.locator(".note.warn").innerText());
  // a second call public right away so it opens and gets ruled
  await A.goto(`${BASE}#/post`); await A.getByRole("button", { name: "ETH" }).click(); await A.waitForTimeout(500);
  await A.getByRole("button", { name: "Short" }).click(); await A.waitForTimeout(300);
  const e = Number((await A.locator(".hint").first().innerText()).replace(/[^0-9.]/g, ""));
  await A.locator("#tg").fill((e * 0.996).toFixed(2)); await A.locator("#sp").fill((e * 1.05).toFixed(2));
  await A.getByRole("button", { name: "Now" }).click(); await A.getByText("Seal and post").click(); await A.waitForURL(/#\/call\/\d+/, { timeout: 60000 });
  const url2 = A.url(); console.log("posted 2", url2);
  await C.goto(url2);
  for (let i = 0; i < 60; i++) { await C.waitForTimeout(3000); await C.reload(); await C.waitForTimeout(1500); const s = await C.locator(".pill").first().innerText(); if (/won|lost|expired/i.test(s)) { console.log("ruled", s); break; } }
  const btn = C.getByText("Re-run the chip in my browser"); if (await btn.count()) { await btn.click(); await C.waitForTimeout(4000); }
  await shot(C, "08-call-ruled");
  console.log(await C.locator(".proof").last().innerText());
  await C.goto(`${BASE}#/`); await C.waitForTimeout(3000); await shot(C, "01-home");
  await C.goto(`${BASE}#/c/${addrA}`); await C.waitForTimeout(3000); await shot(C, "02-caller");
  await C.goto(`${BASE}#/how`); await C.waitForTimeout(800); await shot(C, "09-how");
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
