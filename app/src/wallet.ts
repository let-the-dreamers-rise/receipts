// Two ways in. A browser wallet (OKX Wallet, MetaMask...) or, on testnet, a key kept in this browser and topped
// up with test OKB and tUSDT by the keeper: no install, no faucet, no gas to find.
import { createWalletClient, custom, http, type Address, type Hex, type WalletClient } from "viem";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import type { Net } from "./config";
import { FOLLOWER_KEY_MESSAGE, followerSecretFromSignature, followerPublic } from "./core/call";
import { bytesToHex, hexToBytes } from "viem";

export type Wallet = { address: Address; kind: "browser" | "injected"; wc: WalletClient; sign: (m: string) => Promise<Hex> };
const LK = (n: Net) => `receipts:key:${n.chainId}`;
const SK = (n: Net, a: Address) => `receipts:follower:${n.chainId}:${a.toLowerCase()}`;
const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k: string, v: string | null) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} };

const chainOf = (n: Net) => ({ id: n.chainId, name: n.name, nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 }, rpcUrls: { default: { http: n.rpcs } } });
export const injected = () => (window as any).okxwallet ?? (window as any).ethereum;

export function browserWallet(n: Net, create = false): Wallet | null {
  if (!n.testnet) return null;
  let k = get(LK(n)) as Hex | null;
  if (!k && !create) return null;
  if (!k) { k = generatePrivateKey(); set(LK(n), k); }
  const acct = privateKeyToAccount(k);
  const wc = createWalletClient({ account: acct, chain: chainOf(n), transport: http(n.rpcs[0]) });
  return { address: acct.address, kind: "browser", wc, sign: (m) => acct.signMessage({ message: m }) };
}
export function forgetBrowserWallet(n: Net) { set(LK(n), null); }
export function exportBrowserKey(n: Net) { return get(LK(n)); }

export async function injectedWallet(n: Net): Promise<Wallet> {
  const eth = injected();
  if (!eth) throw new Error("No browser wallet found. Install OKX Wallet, or use a test wallet in this browser.");
  const [address] = await eth.request({ method: "eth_requestAccounts" });
  const hex = "0x" + n.chainId.toString(16);
  try { await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] }); }
  catch (e: any) {
    if (e?.code !== 4902 && !String(e?.message).includes("Unrecognized")) throw e;
    await eth.request({ method: "wallet_addEthereumChain", params: [{ chainId: hex, chainName: n.name, nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 }, rpcUrls: n.rpcs, blockExplorerUrls: n.explorer ? [n.explorer] : [] }] });
  }
  const wc = createWalletClient({ account: address, chain: chainOf(n), transport: custom(eth) });
  return { address, kind: "injected", wc, sign: (m) => wc.signMessage({ account: address, message: m }) };
}

/** The follower key comes from one signature, so the same wallet gets the same key on any device. */
export async function followerSecret(n: Net, w: Wallet): Promise<Uint8Array> {
  const cached = get(SK(n, w.address));
  if (cached) return hexToBytes(cached as Hex);
  const s = followerSecretFromSignature(await w.sign(FOLLOWER_KEY_MESSAGE));
  set(SK(n, w.address), bytesToHex(s));
  return s;
}
export const cachedFollowerSecret = (n: Net, a: Address) => { const c = get(SK(n, a)); return c ? hexToBytes(c as Hex) : null; };
export { followerPublic };

/** keep what a caller sealed on this device, so their own page shows the call before it is public */
export const keepMine = (n: Net, id: number, body: unknown) => set(`receipts:mine:${n.chainId}:${id}`, JSON.stringify(body));
export const mine = (n: Net, id: number) => { const s = get(`receipts:mine:${n.chainId}:${id}`); return s ? JSON.parse(s) : null; };
