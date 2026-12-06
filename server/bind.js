// Discover the tools of another MCP server (Streamable HTTP) — Klieo's "binding" gift.
import dns from "node:dns/promises";
import net from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith("::ffff:")) return isPrivateIp(v.slice(7));
  return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80");
}

async function assertPublicUrl(raw) {
  let url;
  try { url = new URL(raw); } catch { throw new Error("Not a valid URL."); }
  if (url.protocol !== "https:") throw new Error("Only https:// MCP servers can be bound.");
  const addrs = await dns.lookup(url.hostname, { all: true }).catch(() => []);
  if (!addrs.length) throw new Error(`Cannot resolve ${url.hostname}.`);
  if (addrs.some((a) => isPrivateIp(a.address))) throw new Error("Private or local addresses cannot be bound.");
  return url;
}

export async function listRemoteTools(raw) {
  const url = await assertPublicUrl(raw);
  const client = new Client({ name: "klieo-quantum", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(url, {
    fetch: (input, init) => fetch(input, { ...init, redirect: "error", signal: AbortSignal.timeout(10000) }),
  });
  try {
    await client.connect(transport);
    const server = client.getServerVersion();
    const { tools } = await client.listTools();
    return {
      url: url.href,
      server: server ? `${server.name} ${server.version || ""}`.trim() : "unknown",
      tools: tools.map((t) => ({ name: t.name, description: (t.description || "").split("\n")[0].slice(0, 160) })),
    };
  } finally {
    await client.close().catch(() => {});
  }
}
