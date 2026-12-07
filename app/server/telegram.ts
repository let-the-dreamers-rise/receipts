// Receipts on Telegram: callers link their channel; every call they seal is announced as a lock card, and every
// ruling is posted as a receipt with a link anyone can use to re-run the chip. Signal groups already live on
// Telegram, so the record follows the caller to where their audience is. Off unless TG_TOKEN is set.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { verifyMessage, isAddress, type Address } from "viem";

const env = process.env;
const TOKEN = env.TG_TOKEN ?? "";
const API = (env.TG_API ?? "https://api.telegram.org").replace(/\/$/, "");
const APP = (env.APP_URL ?? "http://127.0.0.1:5173/?net=local").replace(/#.*$/, "");
export const tgEnabled = !!TOKEN;
import { linkMessage } from "../src/core/tg.ts";

type Tg = { links: Record<string, { chat: string; at: number }>; sent: Record<string, number>; offset: number; bot?: string };
let SF = "", tg: Tg = { links: {}, sent: {}, offset: 0 };
const save = () => SF && writeFileSync(SF, JSON.stringify(tg));
const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), "tg", ...a);

async function call(method: string, payload: Record<string, unknown>) {
  const r = await fetch(`${API}/bot${TOKEN}/${method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
  const j: any = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error(j.description ?? `telegram ${method} failed (${r.status})`);
  return j.result;
}
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const say = (chat: string | number, html: string, url?: string, label?: string) =>
  call("sendMessage", { chat_id: chat, text: html, parse_mode: "HTML", disable_web_page_preview: true, ...(url ? { reply_markup: { inline_keyboard: [[{ text: label ?? "Open on Receipts", url }]] } } : {}) });

export async function tgInit(dataDir: string, key: string) {
  SF = `${dataDir}/telegram-${key}.json`;
  if (existsSync(SF)) tg = JSON.parse(readFileSync(SF, "utf8"));
  if (!TOKEN) return;
  try { tg.bot = (await call("getMe", {})).username; save(); log(`bot @${tg.bot}`); } catch (e: any) { log("getMe", e.message); }
}
export const tgInfo = () => ({ enabled: tgEnabled, bot: tg.bot ?? null });
export const tgLinkOf = (caller: string) => tg.links[caller.toLowerCase()] ?? null;

/** a caller proves they own the address with a signature, and the bot proves it can post by posting */
export async function tgLink(b: { address?: string; chat?: string; signature?: `0x${string}` }, handleOf: (a: string) => Promise<string | undefined>) {
  if (!TOKEN) return [503, { error: "Telegram is not set up on this keeper." }] as const;
  const chat = String(b.chat ?? "").trim();
  if (!b.address || !isAddress(b.address) || !/^(@[A-Za-z0-9_]{4,32}|-100\d{6,})$/.test(chat) || !b.signature) return [400, { error: "Give a channel like @my_channel and sign the link message." }] as const;
  const ok = await verifyMessage({ address: b.address as Address, message: linkMessage(chat, b.address), signature: b.signature }).catch(() => false);
  if (!ok) return [401, { error: "That signature isn't from this caller's wallet." }] as const;
  const handle = await handleOf(b.address);
  if (!handle) return [400, { error: "Join as a caller first." }] as const;
  try {
    await say(chat, `🧾 <b>${esc(handle)}</b> now posts every call through <b>Receipts</b>.\n\nEach call is sealed on X Layer before the market moves, opens at a public drand round, and is ruled by a TapeOut chip anyone can re-run. Wins and losses both land here. None can be deleted.`, `${APP}#/c/${b.address}`, "See the full record");
  } catch (e: any) { return [400, { error: `The bot couldn't post to ${chat}: ${e.message}. Add @${tg.bot ?? "the bot"} to the channel as an admin who can post, then try again.` }] as const; }
  tg.links[b.address.toLowerCase()] = { chat, at: Math.floor(Date.now() / 1000) }; save();
  log(`linked ${handle} -> ${chat}`);
  return [200, { ok: true, chat }] as const;
}
export function tgUnlink(address: string) { delete tg.links[address.toLowerCase()]; save(); }

const R = (p: number) => `${p >= 0 ? "+" : ""}${(p / 64).toFixed(2)}R`;
const px = (u: number, d: number) => (u / 10 ** d).toLocaleString("en-US", { minimumFractionDigits: Math.min(d, 2), maximumFractionDigits: d });
const ROUND_TIME = (round: number, info: { genesis_time: number; period: number }) => info.genesis_time + (round - 1) * info.period;
const UNSCORED = -2147483648;

/** called after each index pass: post what's new for linked callers (only calls sealed after the link) */
export async function tgNotify(st: any, info: { genesis_time: number; period: number }) {
  if (!TOKEN) return;
  for (const c of st.calls ?? []) {
    if (!c) continue;
    const link = tg.links[c.caller.toLowerCase()];
    if (!link || c.sealedAt < link.at - 5) continue;
    const who = esc(st.callers[c.caller.toLowerCase()]?.handle ?? c.caller.slice(0, 10)), url = `${APP}#/call/${c.id}`;
    const k1 = `sealed:${c.id}`, k2 = `ruled:${c.id}`;
    try {
      if (!tg.sent[k1]) {
        const at = new Date(ROUND_TIME(c.revealRound, info) * 1000).toISOString().replace("T", " ").slice(0, 16) + " UTC";
        await say(link.chat, `🔒 <b>${who}</b> sealed call <b>#${c.id}</b> on X Layer\n\n<pre>token   ▮▮▮▮▮\nside    ▮▮▮▮▮\ntarget  ▮▮▮▮▮\nstop    ▮▮▮▮▮</pre>\nLocked until drand round ${c.revealRound.toLocaleString("en-US")} (${at}). Not the caller, not Receipts: nobody can open it before then.\nSubscribers can read it now.`, url, "Read it now (subscribers)");
        tg.sent[k1] = Date.now(); save();
      }
      const done = ["won", "lost", "expired", "forfeited"].includes(c.state) && (c.state !== "won" || (c.points !== undefined && c.points !== UNSCORED));
      if (done && !tg.sent[k2]) {
        const t = st.tokens[c.token ?? 0] ?? { symbol: "?", decimals: 0 }, d = t.decimals;
        const verdict = c.state === "won" ? "WON" : c.state === "expired" ? "EXPIRED" : c.state === "forfeited" ? "FORFEITED" : "LOST";
        const pts = c.state === "won" ? c.points : c.state === "expired" ? 0 : -64;
        const body = c.token === undefined ? `never opened, so it counts as a loss` :
          `${c.long ? "LONG" : "SHORT"} ${t.symbol}\nentry   ${px(c.entry, d)}\ntarget  ${px(c.target, d)}\nstop    ${px(c.stop, d)}\nhigh    ${px(c.hi ?? 0, d)}\nlow     ${px(c.lo ?? 0, d)}`;
        await say(link.chat, `🧾 <b>${verdict} ${R(pts)}</b> · call #${c.id} by <b>${who}</b>\n\n<pre>${body}</pre>${c.note ? `\n“${esc(c.note)}”\n` : ""}\nRuled by a public TapeOut chip (1,176 NAND gates). Re-run it in your browser and get the same answer.`, url, "Re-run the ruling");
        tg.sent[k2] = Date.now(); save();
      }
    } catch (e: any) { log(`post #${c.id}`, e.message); }
  }
}

/** /start and /record @handle, by long polling (no webhook to host) */
export async function tgPoll(st: any) {
  if (!TOKEN) return;
  const ups = await call("getUpdates", { offset: tg.offset, timeout: 0, allowed_updates: ["message"] });
  for (const u of ups) {
    tg.offset = u.update_id + 1;
    const m = u.message; if (!m?.text) continue;
    const [cmd, arg] = m.text.trim().split(/\s+/);
    try {
      if (/^\/start/.test(cmd)) await say(m.chat.id, `🧾 <b>Receipts</b> keeps a record of crypto calls that nobody can edit.\n\nCallers: link your channel from your caller dashboard and every call you seal is announced here, then posted again with its ruling.\n\nAnyone: send <code>/record @handle</code> to see a caller's record.`, `${APP}#/`, "Open the leaderboard");
      else if (/^\/record/.test(cmd)) {
        const want = String(arg ?? "").toLowerCase().replace(/^@/, "");
        const entry = Object.entries(st.callers ?? {}).find(([, v]: any) => v.handle.toLowerCase().replace(/^@/, "") === want);
        if (!entry) { await say(m.chat.id, `No caller called ${esc(arg ?? "")} yet.`); continue; }
        const [addr, v]: any = entry;
        const mine = (st.calls ?? []).filter((c: any) => c && c.caller.toLowerCase() === addr);
        const won = mine.filter((c: any) => c.state === "won"), lost = mine.filter((c: any) => c.state === "lost" || c.state === "forfeited");
        const score = won.reduce((s: number, c: any) => s + (c.points ?? 0), 0) - 64 * lost.length;
        await say(m.chat.id, `🧾 <b>${esc(v.handle)}</b>\n<pre>score   ${R(score)}\nwins    ${won.length}\nlosses  ${lost.length}\nsealed  ${mine.filter((c: any) => c.state === "sealed").length} open now</pre>\nEvery call is on chain. None deleted.`, `${APP}#/c/${addr}`, "Full record");
      }
    } catch (e: any) { log("reply", e.message); }
  }
  save();
}
