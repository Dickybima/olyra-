# KLIEO

A multichain **MCP agent** for token research on nine chains — **Solana, Base, BNB Chain, Arbitrum, Optimism, Polygon, Robinhood Chain, Elysium and Starknet** — with its own landing site and terminal.
One Node server serves the website, the website's live terminal, and a real MCP endpoint at `/mcp`.

## Quick start

```bash
npm install
```

```bash
cp .env.example .env   # optional
```

```bash
node --env-file=.env server/index.js
```

Open http://localhost:8787. Everything works without any API key — no AI model is involved; every command calls an MCP tool directly.

## The MCP tools

| Tool | What it does |
|---|---|
| `klieo_token_scan` | Token research by contract address: 0–100 safety score, verdict, bundle detection, holders and warnings |
| `klieo_chronicle_remember` / `recall` / `verify` | Hash-chained memory stored in `data/chronicles.json` |
| `klieo_mcp_bind` | Lists the tools of another public MCP server (https only, private IPs refused) |
| `chain_status` | Live block height, freshness, gas and RPC latency of one chain or all nine |
| `chain_get_block` / `chain_get_balance` | Read a block (slot on Solana) or a wallet's native balance on any of the nine chains |
| `chain_tx_simulate` | EVM dry-run: `eth_call` and gas estimate. Nothing is signed or broadcast |

Connect a client:

```bash
claude mcp add --transport http klieo http://localhost:8787/mcp
```

The website's **Codex** page (`/codex`) lists every tool live from the server.

## Token Oracle (`klieo_token_scan`)

Send a contract address (Solana mint or EVM `0x…`) from the website's **Token Scan** section, the terminal (`scan <CA> [chain]`), `GET /api/scan?address=<CA>&chain=<optional>`, or any MCP client.

- **Sources (no API keys):** DexScreener (market), RugCheck (Solana risks, holders, insiders, LP), GoPlus (contract security), Honeypot.is (buy/sell simulation on Base and BNB Chain), and each chain's own RPC (on-chain reads).
- **Score:** starts at 100; every warning subtracts a penalty, and critical findings (honeypot, active mint or freeze authority, rugged) cap it. 80+ SAFE, 60+ CAUTION, 40+ RISKY, below 40 DANGER.
- **Bundle detection (Solana):** finds the launch slot and the wallets that bought in it or the next slot (the footprint of a Jito bundle or coordinated snipe), how much they took and still hold, and how much the dev bought. Works for tokens up to about 7 days old on the public RPC; set `SOLANA_RPC_URL` to a dedicated RPC (Helius, QuickNode…) for speed and deeper history. Older tokens and EVM chains fall back to a "near-identical holder cluster" heuristic.
- **Coverage per chain:** Solana gets RugCheck + GoPlus + launch-bundle detection; Base, BNB Chain, Arbitrum, Optimism, Polygon and Robinhood Chain get GoPlus contract security (plus Honeypot.is on Base/BNB Chain); Elysium and Starknet have no public security scanner yet, so they get market + on-chain checks only and their score is capped at 75.
- **Chain detection:** from DexScreener; an unlisted EVM address is located by checking which chain has contract code at it. You can always pass the chain (`scan <CA> base`).
- Automated research from public data — not financial advice.

## Configuration (`.env`)

- `RPC_<CHAIN>` (e.g. `RPC_BASE`, `RPC_STARKNET`, `RPC_ROBINHOOD`): your own RPC URLs, comma-separated, tried before the free public defaults in `server/chains.js`.
- `KLIEO_ALLOWED_HOSTS`: set to your domain in production.
- `SOLANA_RPC_URL`, `KLIEO_BUNDLE_MAX_PAGES`, `KLIEO_SCAN_LIMIT`: Token Oracle tuning (see above).
- `/terminal`: the full-page console (deep links: `/terminal?q=status`, `/terminal?ca=<address>`).
- `public/js/site-config.js`: your X/Twitter URL (the icon stays hidden while empty) and an optional separate API base.

## Deploy on Vercel

The repo is ready for Vercel: `public/` is served as the static site and `api/index.js` runs the same Express app as a serverless function (`/api/*` and `/mcp` are rewritten to it by `vercel.json`).

In the Vercel project, **Settings → Environment Variables**, add:

- `RPC_<CHAIN>` (optional): dedicated RPCs for heavier traffic.
- **Redis for memory:** Vercel's file system is wiped between invocations, so connect an **Upstash Redis** store from the Vercel Marketplace (Storage tab). It sets `KV_REST_API_URL` / `KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_URL` / `_TOKEN`), and the chronicle uses it automatically. Without it, memory still works but resets whenever the function sleeps.

Redeploy after changing variables.

## Deploy with Docker

```bash
docker build -t klieo .
```

```bash
docker run -p 8787:8787 --env-file .env -v klieo-data:/data klieo
```

## Brand

- Logo: `public/assets/img/logo-klieo-face.webp`, the laurel-crowned muse portrait in a gold ring (favicon: `favicon.png`). The older gold **K** sigil remains at `logo-klieo.svg`. X profile assets are in `brand/x/`.
- Favicon: `favicon.svg` (the K alone, legible at 16px).
- Secondary emblem: the Kleio portrait medallion (`kleio-face.jpg`), used at large sizes only.

## Structure

```
api/      index.js (Vercel entry)
server/   app.js (express + /mcp + /api) · index.js (standalone server) · tools.js · terminal.js · token.js · chronicle.js · chains.js · bind.js
public/   index.html · codex.html · 404.html · css/ · js/ (main.js, temple.js three.js scene, site-config.js) · assets/ · vendor/three
```
