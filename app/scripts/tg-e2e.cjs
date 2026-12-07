// Telegram flow against a mock Bot API: a caller links a channel from the dashboard (signature checked by the keeper),
// seals a call that is public at once, and the channel gets the lock card then the ruled receipt.
const { chromium } = require("playwright");
const fs = require("fs");
const BASE = process.env.BASE ?? "http://127.0.0.1:5173/?net=local", LOG = process.env.TG_LOG ?? "/tmp/claude-0/tgmock/sent.log";
const sent = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : []);
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "dark" })).newPage();
  p.on("pageerror", (e) => console.log("PAGEERR", e.message));
  await p.goto(`${BASE}#/me`); await p.getByText("Create and top up").click(); await p.getByText("Top up test funds").waitFor({ timeout: 60000 }); await p.waitForTimeout(2500);
  await p.goto(`${BASE}#/post`); await p.locator("#h").fill("@tg_tester"); await p.locator("#f").fill("5"); await p.getByText("Join as a caller").click(); await p.getByText("Seal and post").waitFor({ timeout: 60000 });
  await p.goto(`${BASE}#/dashboard`); await p.waitForTimeout(3000);
  await p.locator('input[placeholder="@your_channel"]').fill("@nobot_here"); await p.getByText("Link channel").click(); await p.waitForTimeout(3000);
  console.log("bad channel ->", (await p.locator(".note.err").innerText()).slice(0, 120));
  await p.locator('input[placeholder="@your_channel"]').fill("@tg_tester_calls"); await p.getByText("Link channel").click();
  await p.getByText("Posting to").waitFor({ timeout: 30000 }); console.log("linked");
  const before = sent().length;
  await p.goto(`${BASE}#/post`); await p.getByRole("button", { name: "ETH" }).click(); await p.waitForTimeout(400); await p.getByRole("button", { name: "Short" }).click(); await p.waitForTimeout(300);
  const e = Number((await p.locator(".hint").first().innerText()).replace(/[^0-9.]/g, ""));
  await p.locator("#tg").fill((e * 0.997).toFixed(2)); await p.locator("#sp").fill((e * 1.04).toFixed(2));
  await p.getByRole("button", { name: "Now" }).click(); await p.getByText("Seal and post").click(); await p.waitForURL(/#\/call\/\d+/, { timeout: 60000 });
  const id = Number(p.url().split("/").pop()); console.log("sealed", id);
  for (let i = 0; i < 90; i++) {
    await p.waitForTimeout(3000);
    const mine = sent().slice(before).filter((m) => m.chat_id === "@tg_tester_calls");
    if (mine.some((m) => m.text.includes("WON") || m.text.includes("LOST") || m.text.includes("EXPIRED"))) { mine.forEach((m) => console.log("---\n" + m.text)); break; }
    if (i === 89) { console.log("no ruling posted; got", mine.length); process.exitCode = 1; }
  }
  await p.goto(`${BASE}#/dashboard`); await p.waitForTimeout(2500); await p.screenshot({ path: "/tmp/claude-0/receipts/shots/dashboard-tg.png", fullPage: true });
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
