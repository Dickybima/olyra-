// Minimal EVM JSON-RPC client for the Elysium network.
import { config } from "./config.js";

let nextId = 1;
async function rpc(method, params = []) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(config.elysiumRpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params }),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`Elysium RPC HTTP ${res.status}`);
    const json = await res.json();
    if (json.error) throw new Error(`Elysium RPC: ${json.error.message || JSON.stringify(json.error)}`);
    return json.result;
  } catch (err) {
    if (err.name === "AbortError") throw new Error("Elysium RPC timed out");
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

const hexToBig = (h) => (h == null ? null : BigInt(h));
const hexToNum = (h) => (h == null ? null : Number(BigInt(h)));

export function formatUnits(wei, decimals = 18) {
  const neg = wei < 0n;
  if (neg) wei = -wei;
  const base = 10n ** BigInt(decimals);
  const whole = wei / base;
  const frac = (wei % base).toString().padStart(decimals, "0").replace(/0+$/, "").slice(0, 6);
  return (neg ? "-" : "") + whole.toString() + (frac ? "." + frac : "");
}

export function parseUnits(str, decimals = 18) {
  const s = String(str).trim();
  if (!/^\d+(\.\d+)?$/.test(s)) throw new Error(`Invalid amount: ${str}`);
  const [w, f = ""] = s.split(".");
  return BigInt(w) * 10n ** BigInt(decimals) + BigInt((f + "0".repeat(decimals)).slice(0, decimals) || "0");
}

const isAddress = (a) => /^0x[0-9a-fA-F]{40}$/.test(a || "");

let statusCache = { at: 0, value: null };
export async function status() {
  if (Date.now() - statusCache.at < 5000 && statusCache.value) return statusCache.value;
  const [chainId, blockNumber, gasPrice, block] = await Promise.all([
    rpc("eth_chainId"),
    rpc("eth_blockNumber"),
    rpc("eth_gasPrice").catch(() => null),
    rpc("eth_getBlockByNumber", ["latest", false]),
  ]);
  const value = {
    network: config.elysiumName,
    rpc: config.elysiumRpcUrl,
    chainId: hexToNum(chainId),
    block: hexToNum(blockNumber),
    blockHash: block?.hash ?? null,
    blockTime: block?.timestamp ? new Date(hexToNum(block.timestamp) * 1000).toISOString() : null,
    txInBlock: Array.isArray(block?.transactions) ? block.transactions.length : null,
    gasPriceGwei: gasPrice ? formatUnits(hexToBig(gasPrice), 9) : null,
  };
  statusCache = { at: Date.now(), value };
  return value;
}

export async function getBalance(address) {
  if (!isAddress(address)) throw new Error("Address must be a 0x-prefixed 20-byte hex string.");
  const wei = hexToBig(await rpc("eth_getBalance", [address, "latest"]));
  return { address, balance: formatUnits(wei), symbol: config.elysiumSymbol, wei: wei.toString() };
}

export async function getBlock(number) {
  const tag = number == null || number === "latest" ? "latest" : "0x" + BigInt(number).toString(16);
  const b = await rpc("eth_getBlockByNumber", [tag, false]);
  if (!b) throw new Error(`Block ${number} not found.`);
  return {
    number: hexToNum(b.number),
    hash: b.hash,
    parentHash: b.parentHash,
    time: new Date(hexToNum(b.timestamp) * 1000).toISOString(),
    transactions: b.transactions.length,
    gasUsed: hexToNum(b.gasUsed),
    gasLimit: hexToNum(b.gasLimit),
    miner: b.miner,
  };
}

// Dry-run a transaction: eth_call + eth_estimateGas. Nothing is signed or broadcast.
export async function simulate({ from, to, value = "0", data = "0x" }) {
  if (!isAddress(to)) throw new Error("`to` must be a 0x address.");
  if (from && !isAddress(from)) throw new Error("`from` must be a 0x address.");
  if (!/^0x([0-9a-fA-F]{2})*$/.test(data)) throw new Error("`data` must be 0x-prefixed hex.");
  const tx = { to, data, value: "0x" + parseUnits(value).toString(16) };
  if (from) tx.from = from;
  const out = { to, from: from || null, value: `${value} ${config.elysiumSymbol}`, signed: false, broadcast: false };
  try {
    out.returnData = await rpc("eth_call", [tx, "latest"]);
    out.success = true;
  } catch (e) {
    out.success = false;
    out.revert = e.message;
  }
  try {
    out.gasEstimate = hexToNum(await rpc("eth_estimateGas", [tx]));
  } catch (e) {
    out.gasEstimate = null;
    if (out.success) out.gasNote = e.message;
  }
  return out;
}
