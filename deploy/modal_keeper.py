"""Receipts keeper + Telegram bot on Modal: one always-on container with a stable https URL.

    modal deploy deploy/modal_keeper.py          (from the repo root)

Secrets come from the Modal secret `receipts-keeper` (never from this repo):
    KEEPER_KEY  a keeper key the Receipts admin authorised with setKeeper (not the deployer key)
    TG_TOKEN    the Telegram bot token, APP_URL  the hosted app
Keeper state (index, linked channels, bot offset) lives on the Modal volume `receipts-keeper-data`.
Exactly one container runs (min = max = 1) so two keepers never race and the bot never double-polls.
"""
import json
import os
import subprocess
from pathlib import Path

import modal

REPO = Path(__file__).resolve().parent.parent
APP_DIR = REPO / "app"
# read on the deploying machine only; inside the container these values are already baked into the image env
_DEPLOY_FILE = APP_DIR / "deploy" / "1952.json"
DEPLOY = json.loads(_DEPLOY_FILE.read_text()) if _DEPLOY_FILE.exists() else {"receipts": "", "startBlock": 0}
PORT = 8787

image = (
    modal.Image.from_registry("node:22-bookworm-slim", add_python="3.11")
    .add_local_file(APP_DIR / "package.json", "/app/package.json", copy=True)
    .add_local_file(APP_DIR / "package-lock.json", "/app/package-lock.json", copy=True)
    .run_commands("cd /app && npm ci --no-audit --no-fund")
    .add_local_dir(APP_DIR / "server", "/app/server", copy=True)
    .add_local_dir(APP_DIR / "src" / "core", "/app/src/core", copy=True)
    .add_local_file(APP_DIR / "deploy" / "pools.xlayer.json", "/app/deploy/pools.xlayer.json", copy=True)
    .add_local_file(APP_DIR / "tsconfig.json", "/app/tsconfig.json", copy=True)
    .env({
        "RPC": "https://testrpc.xlayer.tech",
        "CHAIN_ID": "1952",
        "RECEIPTS": DEPLOY["receipts"],
        "START_BLOCK": str(DEPLOY["startBlock"]),
        "PRICES": "mainnet",
        "PRICE_RPC": "https://rpc.xlayer.tech",
        "POOLS": "deploy/pools.xlayer.json",
        "DRAND_API": "https://api.drand.sh",
        "PORT": str(PORT),
        "DATA": "/data",
    })
)

app = modal.App("receipts-keeper")
volume = modal.Volume.from_name("receipts-keeper-data", create_if_missing=True)


@app.function(
    image=image,
    secrets=[modal.Secret.from_name("receipts-keeper")],
    volumes={"/data": volume},
    min_containers=1,
    max_containers=1,
    timeout=24 * 3600,
    cpu=0.125,
    memory=512,
)
@modal.concurrent(max_inputs=200)
@modal.web_server(PORT, startup_timeout=180)
def keeper():
    # the keeper writes its state files under /data; Modal commits the volume in the background
    subprocess.Popen("cd /app && exec npx tsx server/keeper.ts", shell=True, env=os.environ.copy())


@app.function(image=image, volumes={"/data": volume}, timeout=300)
def check():
    """Dry check of the image: node, tsx and the keeper module graph load, without starting a keeper."""
    out = subprocess.run(
        "cd /app && node -v && npx tsx --version && npx tsx -e \"import('./src/core/prices.ts').then(() => console.log('core ok'))\" && ls /data",
        shell=True, capture_output=True, text=True,
    )
    print(out.stdout, out.stderr)
