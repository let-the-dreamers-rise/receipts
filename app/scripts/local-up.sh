#!/usr/bin/env bash
# Local stack: anvil + drand stand-in + deploy + keeper (sim prices) + static app on :5173
set -e
cd "$(dirname "$0")/.."
export PATH=/tmp/claude-0/foundry:$PATH
pkill -f "anvil --hardfork" || true; pkill -f "server/keeper.ts" || true; pkill -f dev-drand.ts || true; pkill -f "http.server 5173" || true
sleep 1
(anvil --hardfork prague --silent --port 8545 > /tmp/claude-0/anvil.log 2>&1 &)
(npx tsx scripts/dev-drand.ts > /tmp/claude-0/drand.log 2>&1 &)
sleep 3
RPC=http://127.0.0.1:8545 PRIVATE_KEY=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80 npx tsx scripts/deploy.ts --tokens deploy/tokens.sim.json > /tmp/claude-0/deploy.log
INFO=$(python3 -c "import json;print(json.dumps(json.load(open('/tmp/claude-0/dev-drand.json'))['info']))")
R=$(python3 -c "import json;print(json.load(open('deploy/31337.json'))['receipts'])")
SB=$(python3 -c "import json;print(json.load(open('deploy/31337.json'))['startBlock'])")
rm -rf /tmp/claude-0/keeper-data
(RPC=http://127.0.0.1:8545 CHAIN_ID=31337 RECEIPTS=$R KEEPER_KEY=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80 DATA=/tmp/claude-0/keeper-data DRAND_API=http://127.0.0.1:8788 DRAND_INFO="$INFO" PRICES=sim SIM_START='[950000,350000,110000,200000]' SIM_VOL=${SIM_VOL:-0.004} SNAP_EVERY=${SNAP_EVERY:-5} START_BLOCK=$SB npx tsx server/keeper.ts > /tmp/claude-0/keeper.log 2>&1 &)
python3 - <<'PY'
import json
d=json.load(open('deploy/31337.json')); info=json.load(open('/tmp/claude-0/dev-drand.json'))['info']
json.dump({"local":{"receipts":d["receipts"],"usd":d["usd"],"processor":d["processor"],"chipId":d["chipId"],"scoreChipId":d["scoreChipId"],"keeper":"http://127.0.0.1:8787","drand":info,"drandApi":"http://127.0.0.1:8788","priceSource":"sim"}},open('dist/receipts.config.json','w'))
PY
(cd dist && python3 -m http.server 5173 > /tmp/claude-0/http.log 2>&1 &)
sleep 4; curl -s localhost:8787/health; echo; echo "up: receipts $R"
