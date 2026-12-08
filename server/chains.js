// The nine chains Klieo reads and scans, and a small multi-chain RPC client.
// Every RPC list can be overridden with RPC_<CHAIN>=url1,url2 (e.g. RPC_BASE, RPC_STARKNET);
// SOLANA_RPC_URL and ELYSIUM_RPC_URL are also honoured.
const env = process.env;
const list = (key, defaults) => (env[key] ? env[key].split(",").map((s) => s.trim()).filter(Boolean) : []).concat(defaults);

export const CHAINS = {
  solana: { name: "Solana", kind: "solana", symbol: "SOL", decimals: 9, rpc: list("RPC_SOLANA", [env.SOLANA_RPC_URL, "https://api.mainnet-beta.solana.com", "https://solana-rpc.publicnode.com"].filter(Boolean)), explorer: "https://solscan.io/token/", goplus: "solana" },
  base: { name: "Base", kind: "evm", chainId: 8453, symbol: "ETH", rpc: list("RPC_BASE", ["https://base-rpc.publicnode.com", "https://mainnet.base.org"]), explorer: "https://basescan.org/token/", goplus: "8453", honeypot: 8453 },
  bsc: { name: "BNB Chain", kind: "evm", chainId: 56, symbol: "BNB", rpc: list("RPC_BSC", ["https://bsc-rpc.publicnode.com", "https://bsc-dataseed.bnbchain.org"]), explorer: "https://bscscan.com/token/", goplus: "56", honeypot: 56 },
  arbitrum: { name: "Arbitrum", kind: "evm", chainId: 42161, symbol: "ETH", rpc: list("RPC_ARBITRUM", ["https://arbitrum-one-rpc.publicnode.com", "https://arb1.arbitrum.io/rpc"]), explorer: "https://arbiscan.io/token/", goplus: "42161" },
  optimism: { name: "Optimism", kind: "evm", chainId: 10, symbol: "ETH", rpc: list("RPC_OPTIMISM", ["https://optimism-rpc.publicnode.com", "https://mainnet.optimism.io"]), explorer: "https://optimistic.etherscan.io/token/", goplus: "10" },
  polygon: { name: "Polygon", kind: "evm", chainId: 137, symbol: "POL", rpc: list("RPC_POLYGON", ["https://polygon-bor-rpc.publicnode.com"]), explorer: "https://polygonscan.com/token/", goplus: "137" },
  robinhood: { name: "Robinhood Chain", kind: "evm", chainId: 4663, symbol: "ETH", rpc: list("RPC_ROBINHOOD", ["https://rpc.mainnet.chain.robinhood.com"]), explorer: "https://robinhoodchain.blockscout.com/token/", goplus: "4663" },
  elysium: { name: "Elysium", kind: "evm", chainId: 99901, symbol: "HYPE", rpc: list("RPC_ELYSIUM", [env.ELYSIUM_RPC_URL || "https://rpc.elysium.kinetiq.xyz"]), explorer: "", goplus: null },
  starknet: { name: "Starknet", kind: "starknet", symbol: "STRK", decimals: 18, rpc: list("RPC_STARKNET", ["https://starknet-rpc.publicnode.com"]), explorer: "https://voyager.online/token/", goplus: null },
};
export const CHAIN_IDS = Object.keys(CHAINS);

const ALIASES = {
  sol: "solana", bnb: "bsc", binance: "bsc", bnbchain: "bsc", arb: "arbitrum", arbitrum1: "arbitrum", op: "optimism",
  matic: "polygon", pol: "polygon", rh: "robinhood", hood: "robinhood", robinhoodchain: "robinhood",
  strk: "starknet", stark: "starknet", ely: "elysium", "base-mainnet": "base",
};
export function resolveChain(name, { required = true } = {}) {
  if (name == null || name === "") { if (required) throw new Error(`Name a chain: ${CHAIN_IDS.join(", ")}.`); return null; }
  const k = String(name).toLowerCase().replace(/[\s_]/g, "");
  const id = CHAINS[k] ? k : ALIASES[k];
  if (!id) throw new Error(`Unknown chain "${name}". Supported: ${CHAIN_IDS.join(", ")}.`);
  return id;
}

export const isEvmAddress = (a) => /^0x[0-9a-fA-F]{40}$/.test(a || "");
export const isSolanaAddress = (a) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a || "");
export const isStarknetAddress = (a) => /^0x[0-9a-fA-F]{50,64}$/.test(a || "");

/* ------------------------------------------------------------------ JSON-RPC with failover */
let nextId = 1;
export async function rpc(chain, method, params = [], timeout = 9000) {
  const c = CHAINS[chain];
  let lastErr;
  for (const url of c.rpc) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params }),
        signal: AbortSignal.timeout(timeout),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.error) {
        const e = new Error(`${c.name} RPC: ${json.error.message || JSON.stringify(json.error)}`);
        e.rpc = true; throw e;
      }
      return json.result;
    } catch (e) {
      if (e.rpc) throw e; // a real answer from the node: don't retry elsewhere
      lastErr = e.name === "TimeoutError" ? new Error(`${c.name} RPC timed out`) : e;
    }
  }
  throw new Error(`${c.name} RPC unreachable (${lastErr?.message || "no endpoint"})`);
}

const hexToBig = (h) => (h == null ? null : BigInt(h));
const hexToNum = (h) => (h == null ? null : Number(BigInt(h)));

export function formatUnits(v, decimals = 18) {
  let x = BigInt(v);
  const neg = x < 0n; if (neg) x = -x;
  const base = 10n ** BigInt(decimals);
  const frac = (x % base).toString().padStart(decimals, "0").replace(/0+$/, "").slice(0, 6);
  return (neg ? "-" : "") + (x / base).toString() + (frac ? "." + frac : "");
}
export function parseUnits(str, decimals = 18) {
  const s = String(str).trim();
  if (!/^\d+(\.\d+)?$/.test(s)) throw new Error(`Invalid amount: ${str}`);
  const [w, f = ""] = s.split(".");
  return BigInt(w) * 10n ** BigInt(decimals) + BigInt((f + "0".repeat(decimals)).slice(0, decimals) || "0");
}

/* ------------------------------------------------------------------ status */
const cache = new Map();
export async function status(chain) {
  const hit = cache.get(chain);
  if (hit && Date.now() - hit.at < 8000) return hit.value;
  const c = CHAINS[chain];
  const t0 = Date.now();
  let value;
  try {
    if (c.kind === "evm") {
      const [id, block, gas] = await Promise.all([rpc(chain, "eth_chainId"), rpc(chain, "eth_getBlockByNumber", ["latest", false]), rpc(chain, "eth_gasPrice").catch(() => null)]);
      value = { block: hexToNum(block.number), blockTime: new Date(hexToNum(block.timestamp) * 1000).toISOString(), txInBlock: block.transactions.length, gasPriceGwei: gas ? formatUnits(hexToBig(gas), 9) : null, chainId: hexToNum(id) };
    } else if (c.kind === "solana") {
      const slot = await rpc(chain, "getSlot", [{ commitment: "confirmed" }]);
      const t = await rpc(chain, "getBlockTime", [slot]).catch(() => null);
      value = { block: slot, blockTime: t ? new Date(t * 1000).toISOString() : null };
    } else {
      const b = await rpc(chain, "starknet_getBlockWithTxHashes", { block_id: "latest" });
      value = { block: b.block_number, blockTime: new Date(b.timestamp * 1000).toISOString(), txInBlock: b.transactions.length };
    }
    value = { chain, name: c.name, symbol: c.symbol, ok: true, latencyMs: Date.now() - t0, ...value };
  } catch (e) {
    value = { chain, name: c.name, symbol: c.symbol, ok: false, error: e.message };
  }
  cache.set(chain, { at: Date.now(), value });
  return value;
}
export const statusAll = () => Promise.all(CHAIN_IDS.map(status));

/* ------------------------------------------------------------------ blocks & balances */
export async function getBlock(chain, number) {
  const c = CHAINS[chain];
  if (c.kind === "evm") {
    const tag = number == null ? "latest" : "0x" + BigInt(number).toString(16);
    const b = await rpc(chain, "eth_getBlockByNumber", [tag, false]);
    if (!b) throw new Error(`Block ${number} not found on ${c.name}.`);
    return { chain, number: hexToNum(b.number), hash: b.hash, time: new Date(hexToNum(b.timestamp) * 1000).toISOString(), transactions: b.transactions.length, gasUsed: hexToNum(b.gasUsed), gasLimit: hexToNum(b.gasLimit) };
  }
  if (c.kind === "solana") {
    const slot = number ?? (await rpc(chain, "getSlot", [{ commitment: "finalized" }]));
    const b = await rpc(chain, "getBlock", [slot, { transactionDetails: "signatures", rewards: false, maxSupportedTransactionVersion: 0 }]);
    if (!b) throw new Error(`Slot ${slot} not found on Solana.`);
    return { chain, number: slot, hash: b.blockhash, time: b.blockTime ? new Date(b.blockTime * 1000).toISOString() : null, transactions: b.signatures.length, parentSlot: b.parentSlot };
  }
  const b = await rpc(chain, "starknet_getBlockWithTxHashes", { block_id: number == null ? "latest" : { block_number: number } });
  return { chain, number: b.block_number, hash: b.block_hash, time: new Date(b.timestamp * 1000).toISOString(), transactions: b.transactions.length, status: b.status };
}

const STRK_TOKEN = "0x04718f5a0fc34cc1af16a1cdee98ffb20c31f5cd61d6ab07201858f4287c938d";
const SN = { // starknet_keccak selectors
  name: "0x361458367e696363fbcc70777d07ebbd2394e89fd0adcaf147faccd1d294d60",
  symbol: "0x216b05c387bab9ac31918a3e61672f4618601f3c598a2f3f2710f37053e1ea4",
  decimals: "0x4c4fb1ab068f6039d5780c68dd0fa2f8742cceb3426d19667778ca7f3518a9",
  total_supply: "0x1557182e4359a1f0c6301278e8f5b35a776ab58d39892581e357578fb287836",
  totalSupply: "0x80aa9fdbfaf9615e4afc7f5f722e265daca5ccc655360fa5ccacf9c267936d",
  owner: "0x2016836a56b71f0d02689e69e326f4f4c1b9057164ef592671cf0d37c8040c0",
  balance_of: "0x35a73cd311a05d46deda634c5ee045db92f811b4e74bca4437fcb5302b7af33",
  balanceOf: "0x2e4263afad30923c891518314c3c95dbe830a16874e8abc5777a9a20b54c76e",
};
const snCall = (address, selector, calldata = []) =>
  rpc("starknet", "starknet_call", { request: { contract_address: address, entry_point_selector: selector, calldata }, block_id: "latest" }).catch(() => null);
const u256 = (r) => (r && r.length ? BigInt(r[0]) + (r[1] ? BigInt(r[1]) << 128n : 0n) : null);

export async function getBalance(chain, address) {
  const c = CHAINS[chain];
  if (c.kind === "evm") {
    if (!isEvmAddress(address)) throw new Error(`${c.name} address must be 0x + 40 hex characters.`);
    const wei = hexToBig(await rpc(chain, "eth_getBalance", [address, "latest"]));
    return { chain, address, balance: formatUnits(wei), symbol: c.symbol };
  }
  if (c.kind === "solana") {
    if (!isSolanaAddress(address)) throw new Error("Not a Solana address.");
    const r = await rpc(chain, "getBalance", [address]);
    return { chain, address, balance: formatUnits(BigInt(r.value), 9), symbol: "SOL" };
  }
  if (!/^0x[0-9a-fA-F]{1,64}$/.test(address)) throw new Error("Not a Starknet address.");
  const r = (await snCall(STRK_TOKEN, SN.balance_of, [address])) || (await snCall(STRK_TOKEN, SN.balanceOf, [address]));
  if (!r) throw new Error("Could not read the STRK balance.");
  return { chain, address, balance: formatUnits(u256(r), 18), symbol: "STRK" };
}

// Dry-run on any EVM chain: eth_call + eth_estimateGas. Nothing is signed or broadcast.
export async function simulate(chain, { from, to, value = "0", data = "0x" }) {
  const c = CHAINS[chain];
  if (c.kind !== "evm") throw new Error(`Simulation is available on EVM chains only (${CHAIN_IDS.filter((k) => CHAINS[k].kind === "evm").join(", ")}).`);
  if (!isEvmAddress(to)) throw new Error("`to` must be a 0x address.");
  if (from && !isEvmAddress(from)) throw new Error("`from` must be a 0x address.");
  if (!/^0x([0-9a-fA-F]{2})*$/.test(data)) throw new Error("`data` must be 0x-prefixed hex.");
  const tx = { to, data, value: "0x" + parseUnits(value).toString(16) };
  if (from) tx.from = from;
  const out = { chain, to, from: from || null, value: `${value} ${c.symbol}`, signed: false, broadcast: false };
  try { out.returnData = await rpc(chain, "eth_call", [tx, "latest"]); out.success = true; }
  catch (e) { out.success = false; out.revert = e.message; }
  try { out.gasEstimate = hexToNum(await rpc(chain, "eth_estimateGas", [tx])); }
  catch (e) { out.gasEstimate = null; if (out.success) out.gasNote = e.message; }
  return out;
}

/* ------------------------------------------------------------------ token introspection */
function decodeString(hex) {
  if (!hex || hex === "0x") return null;
  const h = hex.slice(2);
  try {
    if (h.length >= 128) {
      const len = parseInt(h.slice(64, 128), 16);
      return Buffer.from(h.slice(128, 128 + len * 2), "hex").toString("utf8").replace(/\0/g, "") || null;
    }
    return Buffer.from(h, "hex").toString("utf8").replace(/\0/g, "").trim() || null;
  } catch { return null; }
}

export async function erc20Info(chain, address) {
  const call = (data) => rpc(chain, "eth_call", [{ to: address, data }, "latest"]).catch(() => null);
  const code = await rpc(chain, "eth_getCode", [address, "latest"]);
  if (!code || code === "0x") return { isContract: false };
  const [name, symbol, decimals, supply, owner] = await Promise.all([call("0x06fdde03"), call("0x95d89b41"), call("0x313ce567"), call("0x18160ddd"), call("0x8da5cb5b")]);
  const dec = decimals && decimals !== "0x" ? Number(BigInt(decimals)) : 18;
  return {
    isContract: true,
    codeSize: (code.length - 2) / 2,
    name: decodeString(name), symbol: decodeString(symbol), decimals: dec,
    totalSupply: supply && supply !== "0x" ? formatUnits(BigInt(supply), dec) : null,
    owner: owner && owner.length >= 66 ? "0x" + owner.slice(-40) : null,
    isProxyLike: /363d3d373d3d3d363d73/.test(code) || code.length < 400,
  };
}

// Starknet strings come back either as one short-string felt or as a Cairo ByteArray.
function feltString(r) {
  if (!r || !r.length) return null;
  const txt = (f) => { let h = BigInt(f).toString(16); if (h.length % 2) h = "0" + h; return Buffer.from(h, "hex").toString("utf8"); };
  if (r.length === 1) return txt(r[0]).replace(/\0/g, "") || null;
  const n = Number(BigInt(r[0]));
  let s = "";
  for (let i = 1; i <= n; i++) s += txt(r[i]);
  const pendingLen = Number(BigInt(r[n + 2] || 0));
  if (pendingLen) s += txt(r[n + 1]).slice(-pendingLen);
  return s.replace(/\0/g, "") || null;
}

export async function starknetTokenInfo(address) {
  const classHash = await rpc("starknet", "starknet_getClassHashAt", { block_id: "latest", contract_address: address }).catch(() => null);
  if (!classHash) return { isContract: false };
  const [name, symbol, decimals, supply, supply2, owner] = await Promise.all([
    snCall(address, SN.name), snCall(address, SN.symbol), snCall(address, SN.decimals),
    snCall(address, SN.total_supply), snCall(address, SN.totalSupply), snCall(address, SN.owner),
  ]);
  const dec = decimals?.[0] ? Number(BigInt(decimals[0])) : 18;
  const s = u256(supply || supply2);
  const own = owner?.[0] && BigInt(owner[0]) !== 0n ? owner[0] : null;
  return { isContract: true, classHash, name: feltString(name), symbol: feltString(symbol), decimals: dec, totalSupply: s != null ? formatUnits(s, dec) : null, owner: own, hasOwnerFn: Boolean(owner) };
}

// Which EVM chains have contract code at this address? (used when a token has no DEX listing)
export async function evmChainsWithCode(address) {
  const evm = CHAIN_IDS.filter((k) => CHAINS[k].kind === "evm");
  const res = await Promise.all(evm.map((k) => rpc(k, "eth_getCode", [address, "latest"], 6000).then((c) => (c && c !== "0x" ? k : null), () => null)));
  return res.filter(Boolean);
}
