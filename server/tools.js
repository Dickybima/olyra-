// Klieo's gifts — one definition, exposed both as MCP tools and to the website terminal.
import * as z from "zod/v4";
import * as chronicle from "./chronicle.js";
import * as elysium from "./elysium.js";
import * as oracle from "./oracle.js";
import { listRemoteTools } from "./bind.js";
import { config } from "./config.js";

// Simple per-IP budget for Claude-backed tools.
const llmHits = new Map();
function chargeLlm(ip = "unknown", cost = 1) {
  const now = Date.now(), win = 10 * 60 * 1000;
  const list = (llmHits.get(ip) || []).filter((t) => now - t < win);
  if (list.length + cost > config.llmPerIpPer10Min) {
    throw new Error("The muse needs a moment — oracle limit reached for your address. Try again in a few minutes.");
  }
  for (let i = 0; i < cost; i++) list.push(now);
  llmHits.set(ip, list);
}

export const TOOLS = [
  {
    name: "klieo_oracle_reason",
    title: "Oracle · Reason",
    description: "Ask Klieo a question. She answers with Claude, drawing on relevant chronicle memory.",
    inputSchema: { prompt: z.string().min(1).max(4000).describe("The question or task for the muse") },
    annotations: { readOnlyHint: true, openWorldHint: true },
    run: async ({ prompt }, ctx) => { chargeLlm(ctx.ip); return { answer: await oracle.reason(prompt, ctx.history || []) }; },
  },
  {
    name: "klieo_council_convene",
    title: "Council · Convene",
    description: "Convene three specialist sub-agents (Historian, Strategist, Guardian) on a question and return their voices plus Klieo's verdict.",
    inputSchema: { question: z.string().min(1).max(4000).describe("The decision or question to put before the council") },
    annotations: { readOnlyHint: true, openWorldHint: true },
    run: async ({ question }, ctx) => { chargeLlm(ctx.ip, 4); return oracle.convene(question); },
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
    name: "elysium_network_status",
    title: "Elysium · Network status",
    description: "Read live Elysium network state: chain id, latest block, block time and gas price.",
    inputSchema: {},
    annotations: { readOnlyHint: true, openWorldHint: true },
    run: async () => elysium.status(),
  },
  {
    name: "elysium_get_block",
    title: "Elysium · Get block",
    description: "Fetch an Elysium block by number (or the latest block).",
    inputSchema: { number: z.number().int().min(0).optional().describe("Block number; omit for latest") },
    annotations: { readOnlyHint: true, openWorldHint: true },
    run: async ({ number }) => elysium.getBlock(number),
  },
  {
    name: "elysium_get_balance",
    title: "Elysium · Get balance",
    description: "Read the native-token balance of an address on Elysium.",
    inputSchema: { address: z.string().regex(/^0x[0-9a-fA-F]{40}$/).describe("0x address") },
    annotations: { readOnlyHint: true, openWorldHint: true },
    run: async ({ address }) => elysium.getBalance(address),
  },
  {
    name: "elysium_tx_simulate",
    title: "Elysium · Simulate transaction",
    description: "Dry-run a transaction on Elysium (eth_call + gas estimate). Nothing is signed or broadcast.",
    inputSchema: {
      to: z.string().regex(/^0x[0-9a-fA-F]{40}$/).describe("Destination 0x address"),
      from: z.string().regex(/^0x[0-9a-fA-F]{40}$/).optional().describe("Sender 0x address"),
      value: z.string().regex(/^\d+(\.\d+)?$/).optional().describe("Amount of the native token, e.g. \"0.5\""),
      data: z.string().regex(/^0x([0-9a-fA-F]{2})*$/).optional().describe("Calldata hex"),
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
    run: async (args) => elysium.simulate(args),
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
