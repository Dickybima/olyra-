// Klieo's gifts — one definition, exposed both as MCP tools and to the website terminal.
import * as z from "zod/v4";
import * as chronicle from "./chronicle.js";
import * as chains from "./chains.js";
import { listRemoteTools } from "./bind.js";
import { config } from "./config.js";
import { scanToken } from "./token.js";

// Simple per-IP budget for token scans (which call several outside APIs).
function bucket(limit, message) {
  const hits = new Map();
  return (ip = "unknown", cost = 1) => {
    const now = Date.now(), win = 10 * 60 * 1000;
    const list = (hits.get(ip) || []).filter((t) => now - t < win);
    if (list.length + cost > limit) throw new Error(message);
    for (let i = 0; i < cost; i++) list.push(now);
    hits.set(ip, list);
  };
}
const chargeScan = bucket(Number(process.env.KLIEO_SCAN_LIMIT || 30), "Scan limit reached for your address — try again in a few minutes.");

export const TOOLS = [
  {
    name: "klieo_token_scan",
    title: "Token Oracle · Scan",
    description: "Research a token by contract address on any of the nine supported chains (Solana, Base, BNB Chain, Arbitrum, Optimism, Polygon, Robinhood Chain, Elysium, Starknet): market data, contract safety (mint/freeze authority, honeypot, taxes, owner privileges), liquidity lock, holder concentration, insider wallets and bundle detection at launch. Returns a 0–100 safety score, a verdict (SAFE / CAUTION / RISKY / DANGER) and warnings. Not financial advice.",
    inputSchema: {
      address: z.string().min(32).max(66).describe("Contract address / mint (CA)"),
      chain: z.string().max(20).optional().describe("Optional chain: solana, base, bsc, arbitrum, optimism, polygon, robinhood, elysium, starknet (auto-detected if omitted)"),
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
    run: async ({ address, chain }, ctx) => { chargeScan(ctx.ip); return scanToken(address, chain); },
  },
  {
    name: "klieo_chronicle_remember",
    title: "Chronicle · Remember",
    description: "Write an entry into Klieo's hash-chained chronicle memory. Each entry commits to the previous one, so tampering is detectable.",
    inputSchema: {
      text: z.string().min(1).max(2000).describe("What to remember"),
      tags: z.array(z.string().max(32)).max(8).optional().describe("Optional tags"),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    run: async ({ text, tags }) => chronicle.remember(text, tags || []),
  },
  {
    name: "klieo_chronicle_recall",
    title: "Chronicle · Recall",
    description: "Search Klieo's chronicle memory by keywords. Empty query returns the most recent entries.",
    inputSchema: {
      query: z.string().max(500).optional().describe("Keywords to search for"),
      limit: z.number().int().min(1).max(20).optional().describe("Max entries (default 5)"),
    },
    annotations: { readOnlyHint: true },
    run: async ({ query, limit }) => ({ entries: await chronicle.recall(query || "", limit || 5) }),
  },
  {
    name: "klieo_chronicle_verify",
    title: "Chronicle · Verify",
    description: "Recompute the chronicle's hash chain and report whether every entry is intact.",
    inputSchema: {},
    annotations: { readOnlyHint: true },
    run: async () => chronicle.verify(),
  },
  {
    name: "klieo_mcp_bind",
    title: "MCP · Bind",
    description: "Connect to another public MCP server (Streamable HTTP, https only) and list the tools it offers.",
    inputSchema: { url: z.string().url().describe("https URL of the MCP endpoint, e.g. https://example.com/mcp") },
    annotations: { readOnlyHint: true, openWorldHint: true },
    run: async ({ url }) => listRemoteTools(url),
  },
  {
    name: "chain_status",
    title: "Chains · Status",
    description: `Live status of the supported chains (${chains.CHAIN_IDS.join(", ")}): latest block, block time, gas price and RPC latency. Omit chain for all nine.`,
    inputSchema: { chain: z.string().max(20).optional().describe("One chain, or omit for all") },
    annotations: { readOnlyHint: true, openWorldHint: true },
    run: async ({ chain }) => (chain ? chains.status(chains.resolveChain(chain)) : { chains: await chains.statusAll() }),
  },
  {
    name: "chain_get_block",
    title: "Chains · Get block",
    description: "Fetch a block (or Solana slot) by number on any supported chain, or the latest one.",
    inputSchema: { chain: z.string().max(20).describe(`Chain: ${chains.CHAIN_IDS.join(", ")}`), number: z.number().int().min(0).optional().describe("Block number / slot; omit for latest") },
    annotations: { readOnlyHint: true, openWorldHint: true },
    run: async ({ chain, number }) => chains.getBlock(chains.resolveChain(chain), number),
  },
  {
    name: "chain_get_balance",
    title: "Chains · Get balance",
    description: "Native balance of a wallet on any supported chain (ETH, BNB, POL, SOL, HYPE; STRK on Starknet).",
    inputSchema: { chain: z.string().max(20).describe(`Chain: ${chains.CHAIN_IDS.join(", ")}`), address: z.string().min(32).max(66).describe("Wallet address") },
    annotations: { readOnlyHint: true, openWorldHint: true },
    run: async ({ chain, address }) => chains.getBalance(chains.resolveChain(chain), address),
  },
  {
    name: "chain_tx_simulate",
    title: "Chains · Simulate transaction",
    description: "Dry-run a transaction on an EVM chain (eth_call + gas estimate). Nothing is signed or broadcast.",
    inputSchema: {
      chain: z.string().max(20).describe(`Chain: ${chains.CHAIN_IDS.join(", ")}`),
      to: z.string().regex(/^0x[0-9a-fA-F]{40}$/).describe("Destination 0x address"),
      from: z.string().regex(/^0x[0-9a-fA-F]{40}$/).optional().describe("Sender 0x address"),
      value: z.string().regex(/^\d+(\.\d+)?$/).optional().describe("Amount of the native token, e.g. \"0.5\""),
      data: z.string().regex(/^0x([0-9a-fA-F]{2})*$/).optional().describe("Calldata hex"),
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
    run: async ({ chain, ...args }) => chains.simulate(chains.resolveChain(chain), args),
  },
];

export const toolByName = Object.fromEntries(TOOLS.map((t) => [t.name, t]));

export function registerTools(server, ctx) {
  for (const t of TOOLS) {
    server.registerTool(
      t.name,
      { title: t.title, description: t.description, inputSchema: t.inputSchema, annotations: t.annotations },
      async (args) => {
        try {
          const result = await t.run(args, ctx);
          return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
        } catch (err) {
          return { isError: true, content: [{ type: "text", text: String(err.message || err) }] };
        }
      }
    );
  }
}

export function toolCatalog() {
  return TOOLS.map((t) => ({
    name: t.name,
    title: t.title,
    description: t.description,
    inputSchema: z.toJSONSchema(z.object(t.inputSchema)),
  }));
}
