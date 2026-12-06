# KLIEO QUANTUM

An autonomous **MCP agent** built on the **Elysium** network, with its own landing site.
One Node server serves the website, the website's live terminal, and a real MCP endpoint at `/mcp`.

## Quick start

```bash
npm install
```

```bash
cp .env.example .env   # then fill in ANTHROPIC_API_KEY (or run: ant auth login)
```

```bash
node --env-file=.env server/index.js
```

Open http://localhost:8787. Without Claude credentials, everything works except the oracle and the council.

## The MCP tools

| Tool | What it does |
|---|---|
| `klieo_oracle_reason` | Answers with Claude, drawing on chronicle memory |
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

## Configuration (`.env`)

- `ELYSIUM_RPC_URL`: which Elysium RPC to read. Default is Kinetiq's Elysium (`https://rpc.elysium.kinetiq.xyz`). Point it at another EVM RPC if you mean a different Elysium chain.
- `KLIEO_ALLOWED_HOSTS`: set to your domain in production.
- `KLIEO_LLM_LIMIT`: per-IP budget for Claude calls (protects your bill).
- `public/js/site-config.js`: your X/Twitter URL (the icon stays hidden while empty) and an optional separate API base.

## Deploy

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
server/   index.js (express + /mcp + /api) · tools.js · terminal.js · oracle.js · chronicle.js · elysium.js · bind.js
public/   index.html · codex.html · 404.html · css/ · js/ (main.js, temple.js three.js scene, site-config.js) · assets/ · vendor/three
```
