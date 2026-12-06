# KLIEO QUANTUM

An autonomous **MCP agent** built on the **Elysium** network, with its own landing site.
One Node server serves the website, the website's live terminal, and a real MCP endpoint at `/mcp`.

## Quick start

```bash
npm install
```

```bash
cp .env.example .env   # optional: add a free GROQ_API_KEY
```

```bash
node --env-file=.env server/index.js
```

Open http://localhost:8787. Everything works without any API key: the oracle and council use a free LLM (Pollinations, keyless) unless you add a free `GROQ_API_KEY`, `OPENROUTER_API_KEY` or `GEMINI_API_KEY`.

## The MCP tools

| Tool | What it does |
|---|---|
| `klieo_token_scan` | Token research by contract address: 0–100 safety score, verdict, bundle detection, holders and warnings |
| `klieo_oracle_reason` | Answers with a free LLM (Groq / OpenRouter / Gemini key, or keyless Pollinations), drawing on chronicle memory |
| `klieo_council_convene` | Three sub-agents (Historian, Strategist, Guardian) and a verdict |
| `klieo_chronicle_remember` / `recall` / `verify` | Hash-chained memory stored in `data/chronicles.json` |
| `klieo_mcp_bind` | Lists the tools of another public MCP server (https only, private IPs refused) |
| `elysium_network_status` / `get_block` / `get_balance` | Live reads over Elysium JSON-RPC |
| `elysium_tx_simulate` | `eth_call` and gas estimate. Nothing is signed or broadcast |

Connect a client:

```bash
claude mcp add --transport http klieo-quantum http://localhost:8787/mcp
```

The website's **Codex** page (`/codex`) lists every tool live from the server.

## Token Oracle (`klieo_token_scan`)

Send a contract address (Solana mint or EVM `0x…`) from the website's **Token Scan** section, the terminal (`scan <CA> [chain]`), `GET /api/scan?address=<CA>&chain=<optional>`, or any MCP client.

- **Sources (no API keys):** DexScreener (market), RugCheck (Solana risks, holders, insiders, LP), GoPlus (contract security), Honeypot.is (buy/sell simulation on Ethereum, BSC and Base), Solana RPC and Elysium RPC (on-chain reads).
- **Score:** starts at 100; every warning subtracts a penalty, and critical findings (honeypot, active mint or freeze authority, rugged) cap it. 80+ SAFE, 60+ CAUTION, 40+ RISKY, below 40 DANGER.
- **Bundle detection (Solana):** finds the launch slot and the wallets that bought in it or the next slot (the footprint of a Jito bundle or coordinated snipe), how much they took and still hold, and how much the dev bought. Works for tokens up to about 7 days old on the public RPC; set `SOLANA_RPC_URL` to a dedicated RPC (Helius, QuickNode…) for speed and deeper history. Older tokens and EVM chains fall back to a "near-identical holder cluster" heuristic.
- Elysium tokens get on-chain checks only (no public security APIs cover that chain yet).
- Automated research from public data — not financial advice.

## Configuration (`.env`)

- `ELYSIUM_RPC_URL`: which Elysium RPC to read. Default is Kinetiq's Elysium (`https://rpc.elysium.kinetiq.xyz`). Point it at another EVM RPC if you mean a different Elysium chain.
- `KLIEO_ALLOWED_HOSTS`: set to your domain in production.
- `KLIEO_LLM_LIMIT`: per-IP budget for oracle calls (keeps the free tier from being drained).
- `SOLANA_RPC_URL`, `KLIEO_BUNDLE_MAX_PAGES`, `KLIEO_SCAN_LIMIT`: Token Oracle tuning (see above).
- `/terminal`: the full-page console (deep links: `/terminal?q=status`, `/terminal?ca=<address>`).
- `public/js/site-config.js`: your X/Twitter URL (the icon stays hidden while empty) and an optional separate API base.

## Deploy on Vercel

The repo is ready for Vercel: `public/` is served as the static site and `api/index.js` runs the same Express app as a serverless function (`/api/*` and `/mcp` are rewritten to it by `vercel.json`).

In the Vercel project, **Settings → Environment Variables**, add:

- Optional `GROQ_API_KEY` (free): faster oracle and council. Without it the free keyless Pollinations model is used.
- `ELYSIUM_RPC_URL` (optional): another Elysium RPC.
- **Redis for memory:** Vercel's file system is wiped between invocations, so connect an **Upstash Redis** store from the Vercel Marketplace (Storage tab). It sets `KV_REST_API_URL` / `KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_URL` / `_TOKEN`), and the chronicle uses it automatically. Without it, memory still works but resets whenever the function sleeps.

Redeploy after changing variables.

## Deploy with Docker

```bash
docker build -t klieo-quantum .
```

```bash
docker run -p 8787:8787 --env-file .env -v klieo-data:/data klieo-quantum
```

## Brand

- Primary logo: `public/assets/img/logo-klieo.svg`, a laurel-crowned **K** monogram with a quantum orbit (regenerate with `python3 scripts/make-logo.py`).
- Favicon: `favicon.svg` (the K alone, legible at 16px).
- Secondary emblem: the Kleio portrait medallion (`kleio-face.jpg`), used at large sizes only.

## Structure

```
api/      index.js (Vercel entry)
server/   app.js (express + /mcp + /api) · index.js (standalone server) · tools.js · terminal.js · oracle.js · chronicle.js · elysium.js · bind.js
public/   index.html · codex.html · 404.html · css/ · js/ (main.js, temple.js three.js scene, site-config.js) · assets/ · vendor/three
```
