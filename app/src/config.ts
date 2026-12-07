// Where Receipts lives. A deployment writes ./receipts.config.json next to index.html (scripts/write-config.ts);
// ?net=local picks the local chain for development.
import { QUICKNET, type DrandInfo } from "./core/drand";
export type Net = {
  key: string; name: string; chainId: number; rpcs: string[]; explorer: string; testnet: boolean;
  receipts: `0x${string}`; usd: `0x${string}`; processor: `0x${string}`; chipId: string; scoreChipId: string;
  keeper: string; drand: DrandInfo; drandApi: string;
  priceExplorer: string; // where a snapshot's source block can be checked (X Layer mainnet)
  priceSource: "mainnet" | "sim" | "pooltape";
};
const Z = "0x0000000000000000000000000000000000000000" as const;
export const NETS: Record<string, Net> = {
  testnet: {
    key: "testnet", name: "X Layer testnet", chainId: 1952, testnet: true,
    rpcs: ["https://testrpc.xlayer.tech", "https://xlayertestrpc.okx.com"],
    explorer: "https://www.oklink.com/x-layer-testnet",
    receipts: Z, usd: Z, processor: Z, chipId: "2", scoreChipId: "5", keeper: "", drand: QUICKNET, drandApi: "https://api.drand.sh",
    priceExplorer: "https://www.oklink.com/x-layer", priceSource: "mainnet",
  },
  mainnet: {
    key: "mainnet", name: "X Layer", chainId: 196, testnet: false,
    rpcs: ["https://rpc.xlayer.tech", "https://xlayerrpc.okx.com"],
    explorer: "https://www.oklink.com/x-layer",
    receipts: Z, usd: Z, processor: Z, chipId: "2", scoreChipId: "5", keeper: "", drand: QUICKNET, drandApi: "https://api.drand.sh",
    priceExplorer: "https://www.oklink.com/x-layer", priceSource: "pooltape",
  },
  local: {
    key: "local", name: "Local chain", chainId: 31337, testnet: true, rpcs: ["http://127.0.0.1:8545"], explorer: "",
    receipts: Z, usd: Z, processor: Z, chipId: "2", scoreChipId: "5", keeper: "http://127.0.0.1:8787", drand: QUICKNET, drandApi: "http://127.0.0.1:8788",
    priceExplorer: "", priceSource: "sim",
  },
};
export async function loadNet(): Promise<Net> {
  const q = new URLSearchParams(location.search).get("net") ?? "testnet";
  const base = NETS[q] ?? NETS.testnet;
  try {
    const r = await fetch(`./receipts.config.json`, { cache: "no-store" });
    if (r.ok) { const all = await r.json(); return { ...base, ...(all[base.key] ?? {}) }; }
  } catch {}
  return base;
}
