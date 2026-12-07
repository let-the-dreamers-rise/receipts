// Browser alerts for new calls from callers you follow. They fire while any Receipts tab is open (no server push,
// no email: nothing about you leaves this browser). The last call id seen is kept per wallet in localStorage.
import type { Net } from "./config";
import type { Chain } from "./chain";
import type { Address } from "viem";

const K = (n: Net, a: Address) => `receipts:alerts:${n.chainId}:${a.toLowerCase()}`;
const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k: string, v: string | null) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} };

export const alertsOn = (n: Net, a: Address) => get(K(n, a) + ":on") === "1" && typeof Notification !== "undefined" && Notification.permission === "granted";
export async function enableAlerts(n: Net, a: Address) {
  if (typeof Notification === "undefined") throw new Error("This browser can't show notifications.");
  const p = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (p !== "granted") throw new Error("Notifications are blocked for this site. Allow them in your browser's site settings.");
  set(K(n, a) + ":on", "1");
}
export const disableAlerts = (n: Net, a: Address) => set(K(n, a) + ":on", null);

/** the follower's active subscriptions, caller -> until, from the keeper index */
export function activeSubs(st: any, me: Address, now = Date.now() / 1000) {
  const m = new Map<string, number>();
  for (const s of st?.subs ?? []) if (s.follower.toLowerCase() === me.toLowerCase()) m.set(s.caller.toLowerCase(), Math.max(m.get(s.caller.toLowerCase()) ?? 0, s.until));
  return new Map([...m].filter(([, u]) => u > now));
}

let timer: any = null;
export function startAlerts(n: Net, ch: Chain, me: Address | undefined) {
  clearInterval(timer); timer = null;
  if (!me) return;
  const tick = async () => {
    if (!alertsOn(n, me)) return;
    const st: any = await ch.keeperState().catch(() => null);
    if (!st) return;
    const follow = activeSubs(st, me), handles = st.callers ?? {};
    const lastSeen = Number(get(K(n, me) + ":last") ?? "-1");
    const fresh = (st.calls ?? []).filter((c: any) => c.id > lastSeen && follow.has(c.caller.toLowerCase()));
    const maxId = Math.max(lastSeen, ...(st.calls ?? []).map((c: any) => c.id));
    set(K(n, me) + ":last", String(maxId));
    if (lastSeen < 0) return; // first run: remember where we are, don't flood
    for (const c of fresh.slice(-3)) {
      const who = handles[c.caller.toLowerCase()]?.handle ?? c.caller.slice(0, 8);
      const note = new Notification(`${who} sealed a new call`, { body: "You can read it now, before it goes public.", tag: `call-${c.id}` });
      note.onclick = () => { focus(); location.hash = `#/call/${c.id}`; };
    }
  };
  tick(); timer = setInterval(tick, 15_000);
}
