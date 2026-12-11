# Before You Ape, Ask Klieo

*Cover image: `cover.png`*

---

Every week, thousands of new tokens launch. Some become communities. Many end the same way: a chart that goes straight down, a liquidity pool that disappears, holders who can't sell.

The painful part? Most of those rugs were visible on-chain before they happened.

Klieo exists to read those signs for you.

---

## The problem: the clues were always there

*Image: `01-problem.png`*

When a token rugs, the evidence usually sat in plain sight:

- **Mint authority still open:** the team can print more supply at any time.
- **Liquidity not locked:** the LP can be pulled in one transaction.
- **A bundled launch:** a handful of insider wallets bought the very first block.
- **A hidden sell tax:** you can buy, but selling costs you everything.
- **Whale-heavy holders:** a few wallets own most of the float.

All of this is public. But checking it means jumping between five tools, three explorers and a lot of guesswork. Most people don't, especially when a chart is moving fast.

## Meet Klieo

Klieo is a multichain token agent. You give it a contract address, and it reads the chain for you: market data, contract permissions, liquidity, holders and launch behaviour. Then it returns one clear verdict.

No wallet connection. No sign-up. Just paste and read.

## How it works

*Image: `02-how.png`*

**1. Paste a CA.** Any contract address from any of the nine supported chains. Klieo detects the chain by itself.

**2. Klieo reads the chain.** It pulls live data from DexScreener, RugCheck, GoPlus, Honeypot.is and on-chain RPCs, then cross-checks everything.

**3. Get the verdict.** A safety score from 0 to 100, every check line by line, and warnings written in plain words.

## A real scan

*Image: `03-scan.png`*

Here is a live result from the Klieo terminal for Bonk on Solana: **84/100, SAFE.**

Liquidity, pair age, and mint and freeze authority all pass. Klieo still flags what deserves attention: the metadata is mutable, and the top 10 wallets hold about 41% of supply. You get the good, the bad, and a link to the chart, in seconds.

*(An example, not a recommendation.)*

## What Klieo checks

*Image: `04-checks.png`*

Every scan covers six areas:

- **Market:** price, liquidity, market cap, volume and pair age.
- **Contract:** mint and freeze authority, owner privileges, proxy contracts and open-source status.
- **Honeypot & tax:** can you actually sell? Buy and sell tax are simulated where supported.
- **Liquidity lock:** how much of the LP is locked or burned.
- **Holders:** top-10 concentration, insiders and linked wallets.
- **Bundles:** which wallets bought in the launch slot, and how much they still hold.

## One score, four words

*Image: `05-score.png`*

Everything rolls up into a single score:

- **80–100 — SAFE:** no major red flags found.
- **60–79 — CAUTION:** some risks, so read the warnings.
- **40–59 — RISKY:** several red flags.
- **0–39 — DANGER:** serious red flags.

A high score is not a guarantee, and a low score is not an accusation. It is a fast, honest summary of what the chain shows right now.

## Nine chains, one agent

*Image: `06-chains.png`*

Klieo is live on **Solana, Base, BNB Chain, Arbitrum, Optimism, Polygon, Robinhood Chain, Elysium and Starknet.**

Each chain gets the deepest checks available for it:
- **Solana:** RugCheck data plus launch-slot bundle detection.
- **Base and BNB Chain:** GoPlus security plus honeypot simulation.
- **Arbitrum, Optimism, Polygon and Robinhood Chain:** GoPlus contract security.
- **Elysium and Starknet:** direct on-chain checks.

You never pick the chain. Paste the address, and Klieo figures it out.

## Built for builders: Klieo speaks MCP

*Image: `07-mcp.png`*

Klieo isn't only a website. It is a **Model Context Protocol (MCP) server**, so any MCP-compatible AI (Claude, IDE assistants or your own agents) can call it directly.

Add one entry to your MCP config:

```json
{
  "mcpServers": {
    "klieo": { "type": "http", "url": "https://www.klieo.io/mcp" }
  }
}
```

Your agent then gets tools like `klieo_token_scan`, `chain_status`, `chain_get_balance` and `chain_tx_simulate` across all nine chains.

## Try it now

*Image: `08-cta.png`*

Open **klieo.io/terminal**, paste a contract address, and see what the chain has been saying.

Before you ape, ask Klieo. 🏛

**Website:** klieo.io
**X:** @klieoagent

*Klieo is automated research from public data. Nothing here is financial advice. Always do your own research.*
