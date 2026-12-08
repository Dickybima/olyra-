// The website terminal: parses a command line and runs the matching tool.
import { TOOLS, toolByName } from "./tools.js";
import { CHAINS, CHAIN_IDS, resolveChain } from "./chains.js";

const call = (name, args, ctx) => toolByName[name].run(args, ctx);
const L = (cls, text) => ({ cls, text });
// "<chain> <rest…>" in either order: returns [chain, other args]
function chainArgs(rest, usage) {
  const i = rest.findIndex((x) => { try { resolveChain(x); return true; } catch { return false; } });
  if (i < 0) throw new Error(`${usage} — chains: ${CHAIN_IDS.join(", ")}`);
  return [resolveChain(rest[i]), rest.filter((_, j) => j !== i)];
}
const fmtAge = (iso) => { if (!iso) return "?"; const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000)); return s < 90 ? `${s}s ago` : `${Math.round(s / 60)}m ago`; };

export async function runCommand(input, ctx) {
  const line = String(input || "").trim().slice(0, 4000);
  const [cmdRaw, ...rest] = line.split(/\s+/);
  const cmd = (cmdRaw || "").toLowerCase();
  const arg = rest.join(" ").trim();
  // A bare contract address (pasted on its own, optionally with a chain) is a token scan.
  const isAddr = /^(0x[0-9a-fA-F]{40}|0x[0-9a-fA-F]{50,64}|[1-9A-HJ-NP-Za-km-z]{32,44})$/.test(cmdRaw || "");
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
        L("", "  tools                     list Klieo's MCP tools"),
        L("", "  chains                    live status of all 9 chains"),
        L("", "  status [chain]            one chain's state (all if omitted)"),
        L("", "  block <chain> [number]    read a block (latest if omitted)"),
        L("", "  balance <chain> <address> native balance of a wallet"),
        L("", "  simulate <chain> <0x…> [amount]  dry-run a transfer (EVM, never signed)"),
        L("", "  remember <text>           write to chronicle memory"),
        L("", "  recall [keywords]         search chronicle memory"),
        L("", "  verify                    check the chronicle hash chain"),
        L("", "  bind <https://…/mcp>      discover another MCP server's tools"),
        L("", "  clear                     clear the screen"),
        L("", "  tip: paste a contract address on its own to scan it"),
        L("sys", `chains: ${CHAIN_IDS.join(" · ")}`)
      );
      break;
    case "tools":
    case "tools/list":
      out.push(L("tool", "→ tools/list"), L("ok", `✓ ${TOOLS.length} tools bound from klieo`));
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
      out.push(L(r.score >= 60 ? "ok" : "err", `${r.score >= 80 ? "✓" : r.score >= 40 ? "!" : "✗"} ${name} · ${r.token.chainName || r.token.chain} · score ${r.score}/100 · ${r.verdict}`));
      const m = r.market;
      if (m) out.push(L("", `  price $${m.priceUsd ?? "?"} · liq $${(m.liquidityUsd ?? 0).toLocaleString("en-US")} · mcap $${(m.marketCap ?? m.fdv ?? 0).toLocaleString("en-US")} · age ${m.pairAgeHours != null ? (m.pairAgeHours < 48 ? m.pairAgeHours + "h" : Math.round(m.pairAgeHours / 24) + "d") : "?"}`));
      const icon = { pass: "✓", warn: "!", fail: "✗", info: "·", unknown: "?" };
      for (const c of r.checks) out.push(L(c.status === "fail" ? "err" : c.status === "pass" ? "" : "sys", `  ${icon[c.status] || "·"} ${c.label.padEnd(20)} ${c.detail}`));
      if (r.bundle) out.push(L(r.bundle.status === "detected" ? "err" : "sys", `  ◆ bundle: ${r.bundle.status} — ${r.bundle.detail}`));
      for (const w of r.warnings.filter((w) => w.level !== "info").slice(0, 8)) out.push(L(w.level === "danger" ? "err" : "sys", `  ${w.level === "danger" ? "⚠" : "•"} ${w.text}`));
      if (m?.url) out.push(L("sys", `  ${m.url}`));
      out.push(L("sys", "  " + r.disclaimer));
      break;
    }
    case "chains":
    case "status": {
      const one = rest[0] ? resolveChain(rest[0]) : null;
      out.push(L("tool", `→ tools/call chain_status${one ? ` { chain: "${one}" }` : ""}`));
      const res = await call("chain_status", { chain: one || undefined }, ctx);
      const list = one ? [res] : res.chains;
      for (const c of list) {
        if (!c.ok) { out.push(L("err", `  ✗ ${c.name.padEnd(16)} unreachable — ${c.error}`)); continue; }
        out.push(L("ok", `  ✓ ${c.name.padEnd(16)} block ${String(c.block.toLocaleString("en-US")).padStart(13)} · ${fmtAge(c.blockTime)}${c.gasPriceGwei ? ` · gas ${Number(c.gasPriceGwei).toPrecision(3)} gwei` : ""} · ${c.latencyMs} ms`));
      }
      if (!one) out.push(L("sys", `  ${list.filter((c) => c.ok).length}/${list.length} chains live`));
      break;
    }
    case "block": {
      const [chain, more] = chainArgs(rest, "Usage: block <chain> [number]");
      const n = more[0] ? Number(more[0]) : undefined;
      if (more[0] && !Number.isInteger(n)) throw new Error("Usage: block <chain> [number]");
      out.push(L("tool", `→ tools/call chain_get_block { chain: "${chain}", number: ${more[0] || "latest"} }`));
      const b = await call("chain_get_block", { chain, number: n }, ctx);
      out.push(L("ok", `✓ ${CHAINS[chain].name} ${chain === "solana" ? "slot" : "block"} ${b.number.toLocaleString("en-US")} · ${b.time}`));
      out.push(L("", `  hash ${b.hash}`), L("", `  ${b.transactions} tx${b.gasUsed != null ? ` · gas ${b.gasUsed.toLocaleString("en-US")} / ${b.gasLimit.toLocaleString("en-US")}` : ""}`));
      break;
    }
    case "balance": {
      const [chain, more] = chainArgs(rest, "Usage: balance <chain> <address>");
      if (!more[0]) throw new Error("Usage: balance <chain> <address>");
      out.push(L("tool", `→ tools/call chain_get_balance { chain: "${chain}", address: "${more[0]}" }`));
      const b = await call("chain_get_balance", { chain, address: more[0] }, ctx);
      out.push(L("ok", `✓ ${b.balance} ${b.symbol} on ${CHAINS[chain].name}`));
      break;
    }
    case "simulate": {
      const [chain, more] = chainArgs(rest, "Usage: simulate <chain> <0x to> [amount]");
      const [to, value = "0"] = more;
      if (!to) throw new Error("Usage: simulate <chain> <0x to> [amount]");
      out.push(L("tool", `→ tools/call chain_tx_simulate { chain: "${chain}", to: "${to}", value: "${value}" }`));
      const s = await call("chain_tx_simulate", { chain, to, value }, ctx);
      out.push(L(s.success ? "ok" : "sys", s.success ? `✓ call succeeds · gas ≈ ${s.gasEstimate ?? "?"}` : `✗ would revert: ${s.revert}`));
      out.push(L("sys", "  dry-run only — nothing was signed or broadcast"));
      break;
    }
    case "remember": {
      if (!arg) throw new Error("Usage: remember <text>");
      out.push(L("tool", "→ tools/call klieo_chronicle_remember"));
      const e = await call("klieo_chronicle_remember", { text: arg }, ctx);
      out.push(L("ok", `✓ chronicle #${e.index} sealed · ${e.hash.slice(0, 16)}…`));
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
    case "bind": {
      if (!arg) throw new Error("Usage: bind <https://…/mcp>");
      out.push(L("tool", `→ tools/call klieo_mcp_bind { url: "${arg}" }`));
      const r = await call("klieo_mcp_bind", { url: arg }, ctx);
      out.push(L("ok", `✓ bound ${r.server} · ${r.tools.length} tools`));
      for (const t of r.tools.slice(0, 30)) out.push(L("", `  ${t.name}  ${t.description}`));
      break;
    }
    default:
      out.push(
        L("err", `✗ unknown command: ${cmdRaw}`),
        L("sys", "  type `help` for the list · paste a contract address to scan a token"),
      );
  }
  return { lines: out, muse };
}

