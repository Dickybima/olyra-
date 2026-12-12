// KLIEO — the API + MCP app (Streamable HTTP at /mcp). Used by server/index.js and by Vercel (api/index.js).
import express from "express";
import rateLimit from "express-rate-limit";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { config } from "./config.js";
import { registerTools, toolCatalog, TOOLS } from "./tools.js";
import { runCommand } from "./terminal.js";
import * as chronicle from "./chronicle.js";
import { statusAll, CHAIN_IDS } from "./chains.js";
import { storageKind } from "./chronicle.js";

const startedAt = Date.now();
export const app = express();
app.disable("x-powered-by");
app.set("trust proxy", Number(process.env.TRUST_PROXY || 1));

if (config.allowedHosts.length) {
  app.use((req, res, next) => {
    const host = (req.headers.host || "").replace(/:\d+$/, "");
    if (!config.allowedHosts.includes(host)) return res.status(403).send("Host not allowed");
    next();
  });
}

app.use(express.json({ limit: "64kb" }));
const limiter = rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: "draft-8", legacyHeaders: false });
app.use(["/api", "/mcp"], limiter);
app.use(["/api", "/mcp"], (req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "content-type, mcp-session-id, mcp-protocol-version, authorization");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
  res.setHeader("Access-Control-Expose-Headers", "mcp-session-id");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

/* ---------------- MCP (stateless Streamable HTTP) ---------------- */
function buildServer(ctx) {
  const server = new McpServer(
    { name: "klieo", title: "KLIEO", version: "1.0.0" },
    { instructions: `Klieo is a multichain MCP agent covering ${CHAIN_IDS.join(", ")}: token safety scans (score, bundles, warnings), live chain reads and EVM dry-runs, a hash-chained chronicle memory and MCP binding.` }
  );
  registerTools(server, ctx);
  return server;
}

app.post("/mcp", async (req, res) => {
  const server = buildServer({ ip: req.ip });
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on("close", () => { transport.close(); server.close(); });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error("MCP error:", err);
    if (!res.headersSent) res.status(500).json({ jsonrpc: "2.0", error: { code: -32603, message: "Internal server error" }, id: null });
  }
});
const notAllowed = (req, res) => res.status(405).json({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed." }, id: null });
app.get("/mcp", notAllowed);
app.delete("/mcp", notAllowed);

/* ---------------- Website API ---------------- */
app.get("/api/health", (req, res) => res.json({ ok: true, uptimeSec: Math.round((Date.now() - startedAt) / 1000) }));

app.get("/api/tools", (req, res) => res.json({ tools: toolCatalog() }));

app.get("/api/stats", async (req, res) => {
  const chains = await statusAll();
  res.json({
    tools: TOOLS.length,
    chronicles: await chronicle.count(),
    memory: storageKind(),
    chains,
    chainsLive: chains.filter((c) => c.ok).length,
    uptimeSec: Math.round((Date.now() - startedAt) / 1000),
  });
});

app.get("/api/token", async (req, res) => {
  try {
    const { klieoTokenOverview } = await import("./klieo-token.js");
    res.set("cache-control", "public, max-age=10, s-maxage=15, stale-while-revalidate=30");
    res.json(await klieoTokenOverview());
  } catch (err) {
    res.status(502).json({ error: err.message || String(err) });
  }
});

app.get("/api/scan", async (req, res) => {
  const { address, chain } = req.query;
  if (typeof address !== "string" || !address.trim()) return res.status(400).json({ error: "address is required" });
  try {
    const { toolByName } = await import("./tools.js");
    res.json(await toolByName.klieo_token_scan.run({ address: address.trim(), chain: typeof chain === "string" && chain ? chain : undefined }, { ip: req.ip }));
  } catch (err) {
    res.status(422).json({ error: err.message || String(err) });
  }
});

app.post("/api/terminal", async (req, res) => {
  const { input } = req.body || {};
  if (typeof input !== "string") return res.status(400).json({ error: "input must be a string" });
  try {
    const result = await runCommand(input, { ip: req.ip });
    res.json(result);
  } catch (err) {
    res.json({ lines: [{ cls: "err", text: "✗ " + (err.message || String(err)) }], muse: null });
  }
});

export default app;
