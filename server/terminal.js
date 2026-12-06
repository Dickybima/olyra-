// The website terminal: parses a command line and runs the matching tool.
import { TOOLS, toolByName } from "./tools.js";
import { config } from "./config.js";
import { oracleConfigured } from "./oracle.js";

const call = (name, args, ctx) => toolByName[name].run(args, ctx);
const L = (cls, text) => ({ cls, text });

export async function runCommand(input, ctx) {
  const line = String(input || "").trim().slice(0, 4000);
  const [cmdRaw, ...rest] = line.split(/\s+/);
  const cmd = (cmdRaw || "").toLowerCase();
  const arg = rest.join(" ").trim();
  // A bare contract address (pasted on its own, optionally with a chain) is a token scan.
  const isAddr = /^(0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})$/.test(cmdRaw || "");
  if (isAddr && rest.length <= 1) return runCommand(`scan ${line}`, ctx);
  const out = [];
  let muse = null;

  switch (cmd) {
    case "":
      return { lines: [], muse: null };
    case "help":
    case "?":
      out.push(
        L("sys", "invocations:"),
        L("", "  scan <CA> [chain]         token safety score, bundles & warnings"),
        L("", "  tools                     list the muse's MCP tools"),
        L("", "  status                    live Elysium network state"),
        L("", "  block [number]            read a block (latest if omitted)"),
        L("", "  balance <0x…>             native balance of an address"),
        L("", "  simulate <0x…> [amount]   dry-run a transfer (never signed)"),
        L("", "  remember <text>           write to chronicle memory"),
        L("", "  recall [keywords]         search chronicle memory"),
        L("", "  verify                    check the chronicle hash chain"),
        L("", "  council <question>        convene three sub-agents"),
        L("", "  bind <https://…/mcp>      discover another MCP server's tools"),
        L("", "  clear                     clear the screen"),
        L("", "  …anything else is a question for the oracle.")
      );
      break;
    case "tools":
    case "tools/list":
      out.push(L("tool", "→ tools/list"), L("ok", `✓ ${TOOLS.length} tools bound from klieo-quantum`));
      for (const t of TOOLS) out.push(L("", `  ${t.name.padEnd(26)} ${t.description.split(".")[0]}`));
      break;
    case "scan":
    case "ca":
    case "check": {
      const [ca, chain] = rest;
      if (!ca) throw new Error("Usage: scan <contract address> [chain]");
      out.push(L("tool", `→ tools/call klieo_token_scan { address: "${ca}"${chain ? `, chain: "${chain}"` : ""} }`));
      const r = await call("klieo_token_scan", { address: ca, chain }, ctx);
      const name = `${r.token.name || "Unknown"} (${r.token.symbol || "?"})`;
      out.push(L(r.score >= 60 ? "ok" : "err", `${r.score >= 80 ? "✓" : r.score >= 40 ? "!" : "✗"} ${name} · ${r.token.chain} · score ${r.score}/100 · ${r.verdict}`));
      const m = r.market;
      if (m) out.push(L("", `  price $${m.priceUsd ?? "?"} · liq $${(m.liquidityUsd ?? 0).toLocaleString("en-US")} · mcap $${(m.marketCap ?? m.fdv ?? 0).toLocaleString("en-US")} · age ${m.pairAgeHours != null ? (m.pairAgeHours < 48 ? m.pairAgeHours + "h" : Math.round(m.pairAgeHours / 24) + "d") : "?"}`));
      const icon = { pass: "✓", warn: "!", fail: "✗", info: "·", unknown: "?" };
      for (const c of r.checks) out.push(L(c.status === "fail" ? "err" : c.status === "pass" ? "" : "sys", `  ${icon[c.status] || "·"} ${c.label.padEnd(20)} ${c.detail}`));
      if (r.bundle) out.push(L(r.bundle.status === "detected" ? "err" : "sys", `  ◆ bundle: ${r.bundle.status} — ${r.bundle.detail}`));
      for (const w of r.warnings.filter((w) => w.level !== "info").slice(0, 8)) out.push(L(w.level === "danger" ? "err" : "sys", `  ${w.level === "danger" ? "⚠" : "•"} ${w.text}`));
      if (m?.url) out.push(L("sys", `  ${m.url}`));
      out.push(L("sys", "  " + r.disclaimer));
      muse = r.verdict === "SAFE" ? "The signs are calm. Still, the chronicle never promises tomorrow."
        : r.verdict === "CAUTION" ? "Tread carefully — the omens are mixed."
        : r.verdict === "RISKY" ? "Many warnings gather around this token. I would not trust it lightly."
        : "Danger. The chronicle has seen this pattern end badly.";
      break;
    }
    case "status": {
      out.push(L("tool", "→ tools/call elysium_network_status"));
      const s = await call("elysium_network_status", {}, ctx);
      out.push(L("ok", `✓ ${s.network} · chain ${s.chainId} · block ${s.block?.toLocaleString("en-US")}`));
      out.push(L("", `  block time ${s.blockTime} · ${s.txInBlock ?? "?"} tx · gas ${s.gasPriceGwei ?? "?"} gwei`));
      break;
    }
    case "block": {
      const n = arg ? Number(arg) : undefined;
      if (arg && !Number.isInteger(n)) throw new Error("Usage: block [number]");
      out.push(L("tool", `→ tools/call elysium_get_block { number: ${arg || "latest"} }`));
      const b = await call("elysium_get_block", { number: n }, ctx);
      out.push(L("ok", `✓ block ${b.number.toLocaleString("en-US")} · ${b.time}`));
      out.push(L("", `  hash ${b.hash}`), L("", `  ${b.transactions} tx · gas ${b.gasUsed.toLocaleString("en-US")} / ${b.gasLimit.toLocaleString("en-US")}`));
      break;
    }
    case "balance": {
      if (!arg) throw new Error("Usage: balance <0x address>");
      out.push(L("tool", `→ tools/call elysium_get_balance { address: "${arg}" }`));
      const b = await call("elysium_get_balance", { address: arg }, ctx);
      out.push(L("ok", `✓ ${b.balance} ${b.symbol}`));
      break;
    }
    case "simulate": {
      const [to, value = "0"] = rest;
      if (!to) throw new Error("Usage: simulate <0x to> [amount]");
      out.push(L("tool", `→ tools/call elysium_tx_simulate { to: "${to}", value: "${value}" }`));
      const s = await call("elysium_tx_simulate", { to, value }, ctx);
      out.push(L(s.success ? "ok" : "sys", s.success ? `✓ call succeeds · gas ≈ ${s.gasEstimate ?? "?"}` : `✗ would revert: ${s.revert}`));
      out.push(L("sys", "  dry-run only — nothing was signed or broadcast"));
      break;
    }
    case "remember": {
      if (!arg) throw new Error("Usage: remember <text>");
      out.push(L("tool", "→ tools/call klieo_chronicle_remember"));
      const e = await call("klieo_chronicle_remember", { text: arg }, ctx);
      out.push(L("ok", `✓ chronicle #${e.index} sealed · ${e.hash.slice(0, 16)}…`));
      muse = "I will remember.";
      break;
    }
    case "recall": {
      out.push(L("tool", `→ tools/call klieo_chronicle_recall { query: "${arg}" }`));
      const { entries } = await call("klieo_chronicle_recall", { query: arg, limit: 5 }, ctx);
      if (!entries.length) out.push(L("sys", "  no chronicle matches — try `remember <text>` first"));
      for (const e of entries) out.push(L("", `  #${e.index} ${e.ts.slice(0, 16).replace("T", " ")}  ${e.text}`));
      break;
    }
    case "verify": {
      out.push(L("tool", "→ tools/call klieo_chronicle_verify"));
      const v = await call("klieo_chronicle_verify", {}, ctx);
      out.push(v.ok ? L("ok", `✓ ${v.entries} entries intact${v.head ? " · head " + v.head.slice(0, 16) + "…" : ""}`) : L("sys", `✗ chain broken at entry #${v.brokenAt}`));
      break;
    }
    case "council": {
      if (!arg) throw new Error("Usage: council <question>");
      out.push(L("tool", "→ tools/call klieo_council_convene"));
      const r = await call("klieo_council_convene", { question: arg }, ctx);
      for (const v of r.voices) out.push(L("sys", `  ◆ ${v.name}`), L("", "    " + v.text.replace(/\n+/g, "\n    ")));
      out.push(L("ok", "✓ council verdict"));
      muse = r.verdict;
      break;
    }
    case "bind": {
      if (!arg) throw new Error("Usage: bind <https://…/mcp>");
      out.push(L("tool", `→ tools/call klieo_mcp_bind { url: "${arg}" }`));
      const r = await call("klieo_mcp_bind", { url: arg }, ctx);
      out.push(L("ok", `✓ bound ${r.server} · ${r.tools.length} tools`));
      for (const t of r.tools.slice(0, 30)) out.push(L("", `  ${t.name}  ${t.description}`));
      break;
    }
    default: {
      if (!oracleConfigured()) {
        out.push(
          L("err", `✗ "${cmdRaw}" is not a command, and free-form questions need the oracle (Claude), which is not configured on this server.`),
          L("sys", "  owner: add ANTHROPIC_API_KEY in the server's environment variables and redeploy."),
          L("sys", "  meanwhile try: scan <CA> · status · block · balance <0x…> · recall · help"),
        );
        break;
      }
      out.push(L("tool", "→ tools/call klieo_oracle_reason"));
      const r = await call("klieo_oracle_reason", { prompt: line }, ctx);
      muse = r.answer;
    }
  }
  return { lines: out, muse };
}

export const networkInfo = () => ({ name: config.elysiumName, symbol: config.elysiumSymbol, rpc: config.elysiumRpcUrl });
