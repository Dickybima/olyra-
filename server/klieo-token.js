// $KLIEO token page data: market data from DexScreener, holders rebuilt on-chain
// from the token's Transfer events (no explorer API needed).
import { CHAINS, rpc, formatUnits } from "./chains.js";

const env = process.env;
export const KLIEO_TOKEN = {
  address: (env.KLIEO_TOKEN_ADDRESS || "0x9d9c441d3c2592f58af7ef6a6de0877ed0977ed7").toLowerCase(),
  chain: env.KLIEO_TOKEN_CHAIN || "robinhood",
  // First block to replay Transfer events from: the token's mint block, or any block before it.
  fromBlock: Number(env.KLIEO_TOKEN_FROM_BLOCK || 140079336),
};

const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const ZERO = "0x0000000000000000000000000000000000000000";
const DEAD = new Set([ZERO, "0x000000000000000000000000000000000000dead"]);
// eth_getLogs block range per request: Robinhood Chain RPC takes wide ranges, public Base/other RPCs ~50k.
const CHUNK = Number(env.KLIEO_TOKEN_LOG_CHUNK || (KLIEO_TOKEN.chain === "robinhood" ? 200_000 : 50_000));

// Holder ledger kept in memory and updated incrementally between requests.
const ledger = { balances: new Map(), next: KLIEO_TOKEN.fromBlock, transfers: 0, firstTs: null };
const codeCache = new Map();
let overviewCache = { at: 0, data: null, pending: null };

async function syncLedger() {
  const { chain, address } = KLIEO_TOKEN;
  const head = Number(BigInt(await rpc(chain, "eth_blockNumber", [])));
  while (ledger.next <= head) {
    const to = Math.min(head, ledger.next + CHUNK - 1);
    const logs = await rpc(chain, "eth_getLogs", [{ address, topics: [TRANSFER], fromBlock: "0x" + ledger.next.toString(16), toBlock: "0x" + to.toString(16) }], 20000);
    for (const l of logs) {
      if (!l.topics || l.topics.length < 3) continue;
      const from = "0x" + l.topics[1].slice(26), dest = "0x" + l.topics[2].slice(26);
      const v = BigInt(l.data === "0x" ? 0 : l.data);
      ledger.balances.set(from, (ledger.balances.get(from) || 0n) - v);
      ledger.balances.set(dest, (ledger.balances.get(dest) || 0n) + v);
      ledger.transfers++;
    }
    ledger.next = to + 1;
  }
  return head;
}

async function isContract(addr) {
  if (codeCache.has(addr)) return codeCache.get(addr);
  const code = await rpc(KLIEO_TOKEN.chain, "eth_getCode", [addr, "latest"]).catch(() => null);
  const yes = !!code && code !== "0x";
  codeCache.set(addr, yes);
  return yes;
}

async function call(data) {
  return rpc(KLIEO_TOKEN.chain, "eth_call", [{ to: KLIEO_TOKEN.address, data }, "latest"]).catch(() => null);
}

async function market() {
  const r = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${KLIEO_TOKEN.address}`, { signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw new Error(`DexScreener HTTP ${r.status}`);
  const pairs = ((await r.json()).pairs || []).filter((p) => p.chainId === KLIEO_TOKEN.chain);
  pairs.sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0));
  const p = pairs[0];
  if (!p) return null;
  return {
    pairAddress: p.pairAddress, dex: p.dexId, url: p.url, quote: p.quoteToken?.symbol,
    priceUsd: p.priceUsd ? Number(p.priceUsd) : null, priceNative: p.priceNative ? Number(p.priceNative) : null,
    marketCap: p.marketCap ?? null, fdv: p.fdv ?? null, liquidityUsd: p.liquidity?.usd ?? null,
    volume: p.volume || {}, change: p.priceChange || {}, txns: p.txns || {},
    pairCreatedAt: p.pairCreatedAt || null, image: p.info?.imageUrl || null,
    websites: p.info?.websites || [], socials: p.info?.socials || [],
  };
}

async function build() {
  const [m, head, supplyHex, decHex, nameHex, symHex] = await Promise.all([
    market().catch(() => null), syncLedger(), call("0x18160ddd"), call("0x313ce567"), call("0x06fdde03"), call("0x95d89b41"),
  ]);
  const decimals = decHex && decHex !== "0x" ? Number(BigInt(decHex)) : 18;
  const supply = supplyHex && supplyHex !== "0x" ? BigInt(supplyHex) : null;
  const holders = [...ledger.balances].filter(([a, v]) => v > 0n && !DEAD.has(a)).sort((a, b) => (a[1] > b[1] ? -1 : a[1] < b[1] ? 1 : 0));
  const burned = [...DEAD].reduce((s, a) => s + (ledger.balances.get(a) > 0n ? ledger.balances.get(a) : 0n), 0n);
  const top = await Promise.all(holders.slice(0, 20).map(async ([address, v]) => ({
    address,
    amount: formatUnits(v, decimals),
    pct: supply ? Number((v * 1_000_000n) / supply) / 10_000 : null,
    contract: await isContract(address),
    pool: m?.pairAddress?.toLowerCase() === address,
  })));
  // Uniswap v4 pools have no own address (the id is 32 bytes): their tokens sit in the
  // PoolManager contract, so the largest contract holder is taken to be the pool.
  if (m?.pairAddress?.length === 66 && !top.some((h) => h.pool)) {
    const c = top.find((h) => h.contract);
    if (c) c.pool = true;
  }
  const top10 = top.slice(0, 10).reduce((s, h) => s + (h.pct || 0), 0);
  const top10Wallets = top.filter((h) => !h.pool).slice(0, 10).reduce((s, h) => s + (h.pct || 0), 0);
  return {
    token: {
      address: KLIEO_TOKEN.address, chain: KLIEO_TOKEN.chain, chainName: CHAINS[KLIEO_TOKEN.chain].name,
      name: decodeString(nameHex) || "Klieo", symbol: decodeString(symHex) || "KLIEO", decimals,
      totalSupply: supply != null ? formatUnits(supply, decimals) : null, burned: formatUnits(burned, decimals),
      explorer: CHAINS[KLIEO_TOKEN.chain].explorer + KLIEO_TOKEN.address,
    },
    market: m,
    holders: { count: holders.length, top, top10Pct: Math.round(top10 * 100) / 100, top10WalletsPct: Math.round(top10Wallets * 100) / 100, transfers: ledger.transfers, syncedBlock: head },
    updatedAt: new Date().toISOString(),
  };
}

function decodeString(hex) {
  if (!hex || hex === "0x" || hex.length < 130) return null;
  try {
    const len = Number(BigInt("0x" + hex.slice(66, 130)));
    return Buffer.from(hex.slice(130, 130 + len * 2), "hex").toString("utf8").replace(/\0/g, "") || null;
  } catch { return null; }
}

export async function klieoTokenOverview() {
  if (overviewCache.data && Date.now() - overviewCache.at < 15_000) return overviewCache.data;
  if (!overviewCache.pending) {
    overviewCache.pending = build()
      .then((d) => { overviewCache = { at: Date.now(), data: d, pending: null }; return d; })
      .catch((e) => { overviewCache.pending = null; if (overviewCache.data) return overviewCache.data; throw e; });
  }
  return overviewCache.pending;
}
