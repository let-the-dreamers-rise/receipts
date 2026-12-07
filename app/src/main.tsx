import "./fonts.css";
import "./styles.css";
import "./polish.css";
import { startMotion } from "./motion";
import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import { loadNet, type Net } from "./config";
import { chain, type Chain, type Token } from "./chain";
import { browserWallet, type Wallet } from "./wallet";
import { Top } from "./ui";
import { Home } from "./pages/Home";
import { CallerPage } from "./pages/Caller";
import { CallPage } from "./pages/Call";
import { Post } from "./pages/Post";
import { Me } from "./pages/Me";
import { How } from "./pages/How";
import { Feed } from "./pages/Feed";
import { Dashboard } from "./pages/Dashboard";
import { Explore } from "./pages/Explore";
import { startAlerts } from "./alerts";

export type Ctx = { net: Net; ch: Chain; tokens: Token[]; wallet: Wallet | null; setWallet: (w: Wallet | null) => void };

function useRoute() {
  const [r, setR] = useState(location.hash.slice(1) || "/");
  useEffect(() => {
    const f = () => { setR(location.hash.slice(1) || "/"); scrollTo(0, 0); };
    addEventListener("hashchange", f); return () => removeEventListener("hashchange", f);
  }, []);
  return r;
}

function App() {
  const [base, setBase] = useState<{ net: Net; ch: Chain; tokens: Token[] } | null>(null);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [err, setErr] = useState("");
  const route = useRoute();
  useEffect(() => { if (base) startAlerts(base.net, base.ch, wallet?.address); }, [base, wallet?.address]);
  useEffect(() => {
    (async () => {
      try {
        const net = await loadNet(), ch = chain(net);
        setWallet(browserWallet(net));
        setBase({ net, ch, tokens: await ch.tokens() });
      } catch (e: any) { setErr(e.shortMessage ?? e.message); }
    })();
  }, []);
  if (err) return <div class="wrap narrow"><div class="note err">Could not reach X Layer: {err}</div></div>;
  if (!base) return <div class="wrap"><span class="spin" /></div>;
  const ctx: Ctx = { ...base, wallet, setWallet };
  const p = route.split("?")[0].split("/").filter(Boolean);
  let page;
  if (p[0] === "c" && p[1]) page = <CallerPage key={"c" + p[1]} ctx={ctx} addr={p[1] as `0x${string}`} />;
  else if (p[0] === "call" && p[1]) page = <CallPage key={"call" + p[1]} ctx={ctx} id={Number(p[1])} />;
  else if (p[0] === "post") page = <Post ctx={ctx} />;
  else if (p[0] === "me") page = <Me ctx={ctx} />;
  else if (p[0] === "how") page = <How ctx={ctx} />;
  else if (p[0] === "feed") page = <Feed ctx={ctx} />;
  else if (p[0] === "dashboard") page = <Dashboard ctx={ctx} />;
  else if (p[0] === "calls") page = <Explore ctx={ctx} />;
  else page = <Home ctx={ctx} />;
  return (<>
    <Top netName={ctx.net.name} route={"/" + (p[0] ?? "")} me={wallet?.address} />
    {page}
    <footer class="foot"><div class="wrap" style="padding-bottom:0">
      <div class="cols">
        <div><b>Receipts</b><span>Crypto calls sealed before the move, opened by a public time-lock, ruled by a TapeOut chip. Not investment advice: a record of calls, not a recommendation.</span></div>
        <div><b>Product</b><a href="#/">Leaderboard</a><a href="#/calls">Explore calls</a><a href="#/feed">Your feed</a><a href="#/dashboard">Caller dashboard</a><a href="#/post">Post a call</a><a href="#/me">Wallet</a></div>
        <div><b>Proof</b><a href="#/how">How it works</a><a href="#/how">What it doesn't do</a><span class="faint mono">chips #{ctx.net.chipId} and #{ctx.net.scoreChipId}</span></div>
        <div><b>Network</b><span>Calls on {ctx.net.name}</span><span>Prices from X Layer mainnet pools</span><span>Time-lock by drand quicknet</span></div>
      </div>
      <div class="word" aria-hidden="true">Receipts</div>
      <div class="legal"><span>Every call stays on the record. Wins and losses.</span><span class="mono">processor {ctx.net.processor.slice(0, 6)}…{ctx.net.processor.slice(-4)}</span></div>
    </div></footer>
    <svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="rough"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" result="n" /><feDisplacementMap in="SourceGraphic" in2="n" scale="2.2" /></filter></svg>
  </>);
}

render(<App />, document.getElementById("app")!);
startMotion();
