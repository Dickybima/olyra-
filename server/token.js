// Token Oracle — research a token by contract address (CA):
// market data, contract safety, holder concentration, bundle detection, a 0–100 safety score and warnings.
//
// Sources: DexScreener (market), GoPlus (EVM + Solana contract security), Honeypot.is (EVM buy/sell simulation),
// RugCheck (Solana risks, holders, insiders), Solana RPC (first-slot bundle analysis), chain RPCs (on-chain reads).
// Chains: Solana, Base, BNB Chain, Arbitrum, Optimism, Polygon, Robinhood Chain, Elysium, Starknet (see chains.js).
import { CHAINS, CHAIN_IDS, resolveChain, erc20Info, starknetTokenInfo, evmChainsWithCode, isEvmAddress, isSolanaAddress, isStarknetAddress } from "./chains.js";

const SOLANA_RPC = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
const SOLANA_MAX_PAGES = Number(process.env.KLIEO_BUNDLE_MAX_PAGES || 5); // 1000 signatures per page
const UA = { "user-agent": "klieo/1.0", accept: "application/json" };

const DEAD = new Set(["0x0000000000000000000000000000000000000000", "0x000000000000000000000000000000000000dead"]);

const isEvm = isEvmAddress, isSolana = isSolanaAddress, isStarknet = isStarknetAddress;
const sameAddr = (a, b) => {
  if (!a || !b) return false;
  if (/^0x[0-9a-f]+$/i.test(a) && /^0x[0-9a-f]+$/i.test(b)) return BigInt(a) === BigInt(b);
  return a === b;
};
const num = (v) => (v == null || v === "" ? null : Number(v));
const round = (v, d = 2) => (v == null || !isFinite(v) ? null : Math.round(v * 10 ** d) / 10 ** d);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, opts = {}, timeout = 12000) {
  const res = await fetch(url, { ...opts, headers: { ...UA, ...(opts.headers || {}) }, signal: AbortSignal.timeout(timeout) });
  if (!res.ok) throw new Error(`${new URL(url).host} HTTP ${res.status}`);
  return res.json();
}
const settle = (p) => p.then((value) => ({ ok: true, value }), (error) => ({ ok: false, error: error.message || String(error) }));

/* ------------------------------------------------------------------ market */
async function dexscreener(address, only) {
  const d = await getJson(`https://api.dexscreener.com/latest/dex/tokens/${address}`);
  const pairs = (d.pairs || [])
    .filter((p) => CHAINS[p.chainId] && (!only || p.chainId === only))
    .filter((p) => sameAddr(p.baseToken?.address, address) || sameAddr(p.quoteToken?.address, address));
  if (!pairs.length) return null;
  pairs.sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0));
  const p = pairs[0];
  const sameChain = pairs.filter((x) => x.chainId === p.chainId);
  pairs.length = 0; pairs.push(...sameChain);
  const isBase = sameAddr(p.baseToken.address, address);
  const tok = isBase ? p.baseToken : p.quoteToken;
  const created = Math.min(...pairs.map((x) => x.pairCreatedAt || Infinity));
  return {
    chain: p.chainId,
    name: tok.name,
    symbol: tok.symbol,
    priceUsd: isBase ? num(p.priceUsd) : null,
    liquidityUsd: round(pairs.reduce((s, x) => s + (x.liquidity?.usd || 0), 0), 0),
    fdv: num(p.fdv),
    marketCap: num(p.marketCap),
    volume24h: num(p.volume?.h24),
    buys24h: p.txns?.h24?.buys ?? null,
    sells24h: p.txns?.h24?.sells ?? null,
    priceChange24h: num(p.priceChange?.h24),
    pairAgeHours: isFinite(created) ? round((Date.now() - created) / 3.6e6, 1) : null,
    pairCreatedAt: isFinite(created) ? created : null,
    dex: p.dexId,
    pairs: pairs.length,
    url: p.url,
    image: p.info?.imageUrl || null,
    socials: [...(p.info?.websites || []).map((w) => w.url), ...(p.info?.socials || []).map((s) => s.url)].slice(0, 6),
  };
}

/* ------------------------------------------------------------------ report builder */
class Report {
  constructor() { this.penalty = 0; this.cap = 100; this.checks = []; this.warnings = []; }
  check(label, status, detail) { this.checks.push({ label, status, detail }); }
  warn(level, text, penalty = 0, cap) {
    this.warnings.push({ level, text });
    this.penalty += penalty;
    if (cap != null) this.cap = Math.min(this.cap, cap);
  }
  score() { return Math.max(0, Math.min(this.cap, Math.round(100 - this.penalty))); }
}

function verdictOf(score) {
  if (score >= 80) return "SAFE";
  if (score >= 60) return "CAUTION";
  if (score >= 40) return "RISKY";
  return "DANGER";
}

function marketChecks(r, m) {
  if (!m) {
    r.check("Market", "fail", "No DEX pair found on DexScreener");
    r.warn("danger", "No trading pair found — cannot be bought or sold on a tracked DEX.", 25);
    return;
  }
  const liq = m.liquidityUsd ?? 0;
  if (liq < 5000) { r.check("Liquidity", "fail", `$${liq.toLocaleString("en-US")}`); r.warn("danger", `Very low liquidity ($${liq.toLocaleString("en-US")}) — easy to manipulate, hard to exit.`, 20); }
  else if (liq < 25000) { r.check("Liquidity", "warn", `$${liq.toLocaleString("en-US")}`); r.warn("warn", `Low liquidity ($${liq.toLocaleString("en-US")}).`, 8); }
  else r.check("Liquidity", "pass", `$${liq.toLocaleString("en-US")}`);

  if (m.pairAgeHours != null) {
    if (m.pairAgeHours < 24) { r.check("Pair age", "warn", `${m.pairAgeHours} h`); r.warn("warn", `Brand-new pair (${m.pairAgeHours} hours old) — most rugs happen in the first day.`, 8); }
    else r.check("Pair age", "pass", m.pairAgeHours < 72 ? `${m.pairAgeHours} h` : `${round(m.pairAgeHours / 24, 0)} days`);
  }
  if (m.buys24h != null && m.sells24h != null && m.buys24h > 30 && m.sells24h === 0) {
    r.warn("danger", "Many buys but zero sells in 24h — classic honeypot pattern.", 25);
  }
  if (m.fdv && liq && m.fdv / liq > 100) r.warn("warn", `FDV is ${round(m.fdv / liq, 0)}× liquidity — thin market for its valuation.`, 5);
}

// Groups of ≥3 wallets holding almost identical amounts are a common footprint of bundled buys.
function similarHolderCluster(holders) {
  const list = holders.filter((h) => h.pct >= 0.3).map((h) => h.pct).sort((a, b) => a - b);
  let best = [];
  for (let i = 0; i < list.length; i++) {
    const group = list.filter((p) => p >= list[i] && p <= list[i] * 1.02);
    if (group.length > best.length) best = group;
  }
  const total = best.reduce((s, p) => s + p, 0);
  return best.length >= 4 && total >= 5 ? { wallets: best.length, pct: round(best.reduce((s, p) => s + p, 0)) } : null;
}

function holderChecks(r, holders, holderCount) {
  if (!holders.length) { r.check("Holders", "unknown", "No holder data"); return; }
  const top10 = round(holders.slice(0, 10).reduce((s, h) => s + h.pct, 0));
  const biggest = holders[0];
  if (top10 > 50) { r.check("Top 10 holders", "fail", `${top10}%`); r.warn("danger", `Top 10 wallets hold ${top10}% of supply (excluding pools/burn).`, 15); }
  else if (top10 > 30) { r.check("Top 10 holders", "warn", `${top10}%`); r.warn("warn", `Top 10 wallets hold ${top10}% of supply.`, 7); }
  else r.check("Top 10 holders", "pass", `${top10}%`);
  if (biggest && biggest.pct > 15) r.warn(biggest.pct > 30 ? "danger" : "warn", `One wallet holds ${round(biggest.pct)}% (${short(biggest.address)}).`, biggest.pct > 30 ? 12 : 6);
  if (holderCount != null && holderCount < 100) r.warn("warn", `Only ${holderCount} holders.`, 4);
  return top10;
}

// LP-lock data is unreliable for concentrated-liquidity pools; on old, deep markets it matters little.
const matureMarket = (m) => m && m.pairAgeHours > 24 * 30 && (m.liquidityUsd || 0) > 250000;

const short = (a) => (a ? `${a.slice(0, 4)}…${a.slice(-4)}` : "?");

/* ------------------------------------------------------------------ EVM */
async function scanEvm(address, chain, r, out) {
  const gpId = CHAINS[chain]?.goplus;
  const hpId = CHAINS[chain]?.honeypot;
  if (!gpId) return scanOnchainEvm(address, chain, r, out);
  const [gp, hp] = await Promise.all([
    gpId ? settle(getJson(`https://api.gopluslabs.io/api/v1/token_security/${gpId}?contract_addresses=${address}`)) : Promise.resolve({ ok: false, error: `GoPlus does not cover ${chain}` }),
    hpId ? settle(getJson(`https://api.honeypot.is/v2/IsHoneypot?address=${address}&chainID=${hpId}`)) : Promise.resolve(null),
  ]);
  if (gpId) out.sources.push("GoPlus");
  if (hpId) out.sources.push("Honeypot.is");

  const g = gp.ok ? Object.values(gp.value.result || {})[0] : null;
  if (!g) {
    r.check("Contract security", "unknown", gp.error || "No GoPlus data for this token");
    r.warn("warn", "Contract security data unavailable for this chain — treat with extra care.", 10);
  } else {
    out.token.name ||= g.token_name; out.token.symbol ||= g.token_symbol;
    const flag = (k) => g[k] === "1";
    if (flag("is_honeypot")) r.warn("danger", "HONEYPOT — tokens cannot be sold.", 100, 5);
    if (flag("cannot_sell_all")) r.warn("danger", "Holders cannot sell their full balance.", 30, 20);
    if (flag("cannot_buy")) r.warn("danger", "Token cannot be bought.", 20);
    r.check("Honeypot", flag("is_honeypot") ? "fail" : "pass", flag("is_honeypot") ? "Cannot sell" : "Sellable (GoPlus)");

    const buy = num(g.buy_tax) * 100 || 0, sell = num(g.sell_tax) * 100 || 0;
    const taxStatus = Math.max(buy, sell) > 10 ? "fail" : Math.max(buy, sell) > 5 ? "warn" : "pass";
    r.check("Buy / sell tax", taxStatus, `${round(buy, 1)}% / ${round(sell, 1)}%`);
    if (taxStatus === "fail") r.warn("danger", `High tax: buy ${round(buy, 1)}%, sell ${round(sell, 1)}%.`, 20);
    else if (taxStatus === "warn") r.warn("warn", `Tax: buy ${round(buy, 1)}%, sell ${round(sell, 1)}%.`, 7);

    const open = g.is_open_source === "1";
    r.check("Verified source", open ? "pass" : "fail", open ? "Open source" : "Not verified");
    if (!open) r.warn("danger", "Contract source is not verified — its code cannot be audited.", 20);

    const owner = (g.owner_address || "").toLowerCase();
    const renounced = !owner || DEAD.has(owner);
    r.check("Ownership", renounced ? "pass" : "warn", renounced ? "Renounced" : `Owner ${short(owner)}`);
    if (!renounced) r.warn("warn", "Owner has not renounced control of the contract.", 5);

    const risky = [
      ["is_mintable", "Owner can mint new tokens.", renounced ? 5 : 15],
      ["owner_change_balance", "Owner can change wallet balances.", 30],
      ["hidden_owner", "Contract has a hidden owner.", 20],
      ["can_take_back_ownership", "Ownership can be reclaimed after renouncing.", 20],
      ["selfdestruct", "Contract can self-destruct.", 20],
      ["transfer_pausable", "Trading can be paused by the owner.", 10],
      ["is_blacklisted", "Contract has a blacklist function.", 7],
      ["slippage_modifiable", "Owner can change the tax at any time.", 10],
      ["personal_slippage_modifiable", "Owner can set a custom tax per wallet.", 12],
      ["external_call", "Contract makes external calls (behaviour can change).", 5],
      ["trading_cooldown", "Trading cooldown enabled.", 4],
      ["is_proxy", "Upgradeable proxy — code can be replaced.", 8],
      ["anti_whale_modifiable", "Max-transaction limits can be changed.", 4],
    ];
    const hits = risky.filter(([k]) => flag(k));
    for (const [, text, p] of hits) r.warn(p >= 15 ? "danger" : "warn", text, p);
    r.check("Owner privileges", hits.length ? (hits.some(([, , p]) => p >= 15) ? "fail" : "warn") : "pass", hits.length ? `${hits.length} risky function(s)` : "None found");

    const sameCreator = num(g.honeypot_with_same_creator) || 0;
    if (sameCreator > 0) r.warn("warn", `Creator wallet has deployed ${sameCreator} honeypot token(s) before.`, Math.min(15, 5 * sameCreator));
    const creatorPct = (num(g.creator_percent) || 0) * 100;
    if (creatorPct > 5) r.warn(creatorPct > 15 ? "danger" : "warn", `Creator still holds ${round(creatorPct)}% of supply.`, creatorPct > 15 ? 12 : 5);

    // LP lock: share of LP tokens that are locked or burned
    const lp = g.lp_holders || [];
    if (lp.length) {
      const locked = lp.filter((h) => h.is_locked === 1 || DEAD.has((h.address || "").toLowerCase())).reduce((s, h) => s + num(h.percent) * 100, 0);
      out.liquidity = { lockedOrBurnedPct: round(locked) };
      if (locked < 50 && matureMarket(out.market)) r.check("LP locked / burned", "info", `${round(locked)}% (mature market)`);
      else if (locked < 50) { r.check("LP locked / burned", "warn", `${round(locked)}%`); r.warn("warn", `Only ${round(locked)}% of liquidity is locked or burned — the dev can pull liquidity.`, 10); }
      else r.check("LP locked / burned", "pass", `${round(locked)}%`);
    }

    const holders = (g.holders || [])
      .filter((h) => !DEAD.has((h.address || "").toLowerCase()) && !h.is_locked && !(h.is_contract && /pair|pool|lp|uniswap|pancake|aerodrome/i.test(h.tag || "")))
      .filter((h) => !(h.is_contract === 1 && !h.tag)) // unnamed contracts are usually pools/lockers
      .map((h) => ({ address: h.address, pct: num(h.percent) * 100, label: h.tag || null }));
    out.holders = { count: num(g.holder_count), top: holders.slice(0, 10).map((h) => ({ ...h, pct: round(h.pct) })) };
    out.holders.top10Pct = holderChecks(r, holders, out.holders.count);
    const cluster = similarHolderCluster(holders);
    out.bundle = cluster
      ? { status: "suspected", method: "holder-cluster", wallets: cluster.wallets, holdingPct: cluster.pct, detail: `${cluster.wallets} wallets hold near-identical amounts (${cluster.pct}% together) — typical of a bundled launch.` }
      : { status: "none", method: "holder-cluster", detail: "No cluster of identical-size holders among the top wallets." };
    if (cluster) r.warn(cluster.pct > 15 ? "danger" : "warn", out.bundle.detail, cluster.pct > 15 ? 12 : 6);
  }

  if (hp && hp.ok) {
    const h = hp.value;
    out.simulation = {
      isHoneypot: h.honeypotResult?.isHoneypot ?? null,
      buyTax: round(h.simulationResult?.buyTax, 1), sellTax: round(h.simulationResult?.sellTax, 1),
      risk: h.summary?.risk || null,
    };
    if (h.honeypotResult?.isHoneypot) r.warn("danger", `Sell simulation failed — honeypot (${h.honeypotResult.honeypotReason || "cannot sell"}).`, 100, 5);
    for (const f of h.summary?.flags || []) {
      const text = typeof f === "string" ? f : f.description || f.flag;
      if (text) r.warn(f.severity === "high" || f.severity === "critical" ? "danger" : "warn", `Honeypot.is: ${text}`, f.severity === "high" || f.severity === "critical" ? 10 : 3);
    }
    if (h.simulationSuccess) r.check("Buy/sell simulation", h.honeypotResult?.isHoneypot ? "fail" : "pass", h.honeypotResult?.isHoneypot ? "Sell fails" : `Sell works · tax ${out.simulation.sellTax ?? 0}%`);
  }
}

/* ------------------------------------------------------------------ EVM without a security API (on-chain only) */
async function scanOnchainEvm(address, chain, r, out) {
  const c = CHAINS[chain];
  out.sources.push(`${c.name} RPC`);
  const info = await erc20Info(chain, address);
  if (!info.isContract) {
    r.warn("danger", `No contract exists at this address on ${c.name}.`, 100, 0);
    r.check("Contract", "fail", "No code at address");
    return;
  }
  out.token.name ||= info.name; out.token.symbol ||= info.symbol;
  out.onchain = info;
  r.check("Contract", "pass", `${info.codeSize.toLocaleString("en-US")} bytes`);
  r.check("Total supply", info.totalSupply ? "info" : "warn", info.totalSupply || "unknown");
  const renounced = !info.owner || DEAD.has(info.owner.toLowerCase());
  r.check("Ownership", renounced ? "pass" : "warn", renounced ? "Renounced / no owner()" : `Owner ${short(info.owner)}`);
  if (!renounced) r.warn("warn", "Owner has not renounced control of the contract.", 8);
  if (info.isProxyLike) r.warn("warn", "Contract looks like a proxy — its logic can be swapped.", 10);
  r.warn("info", `${c.name} tokens are checked on-chain only (no third-party security scanner covers this chain yet), so the score is capped at 75.`, 10, 75);
}

/* ------------------------------------------------------------------ Starknet (on-chain only) */
async function scanStarknet(address, r, out) {
  out.sources.push("Starknet RPC");
  const info = await starknetTokenInfo(address);
  if (!info.isContract) {
    r.warn("danger", "No contract is deployed at this address on Starknet.", 100, 0);
    r.check("Contract", "fail", "Not deployed");
    return;
  }
  out.token.name ||= info.name; out.token.symbol ||= info.symbol;
  out.onchain = info;
  r.check("Contract", "pass", `Class ${short(info.classHash)}`);
  r.check("Token interface", info.name || info.symbol ? "pass" : "warn", info.name || info.symbol ? `${info.name || "?"} (${info.symbol || "?"}) · ${info.decimals} decimals` : "name()/symbol() not readable");
  r.check("Total supply", info.totalSupply ? "info" : "warn", info.totalSupply || "unknown");
  if (info.owner) { r.check("Ownership", "warn", `Owner ${short(info.owner)}`); r.warn("warn", "Contract has an owner who may hold admin powers (mint, upgrade, pause).", 8); }
  else r.check("Ownership", "pass", info.hasOwnerFn ? "Renounced (owner = 0)" : "No owner() function");
  r.warn("info", "Starknet tokens are checked on-chain only (no third-party security scanner covers Starknet yet), so the score is capped at 75.", 10, 75);
}

/* ------------------------------------------------------------------ Solana */
async function solRpc(method, params, tries = 4) {
  for (let i = 0; ; i++) {
    const res = await fetch(SOLANA_RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(12000) });
    const j = await res.json().catch(() => ({}));
    const limited = res.status === 429 || j.error?.code === 429;
    if (limited && i < tries) { await sleep(700 * (i + 1)); continue; }
    if (j.error) throw new Error(`Solana RPC: ${j.error.message}`);
    if (!res.ok) throw new Error(`Solana RPC HTTP ${res.status}`);
    return j.result;
  }
}

// Bundle detection: find the token's launch slot and the wallets that bought in it (or the next slot) —
// the footprint of a Jito bundle / coordinated snipe.
//   Strategy A: page back through the mint's signatures (cheap for quiet tokens).
//   Strategy B: for busy tokens, binary-search the slot at the pair's creation time and read those blocks directly.
const txOwnerDeltas = (tx, mint) => {
  const pre = {}, post = {};
  for (const b of tx.meta?.preTokenBalances || []) if (b.mint === mint) pre[b.owner] = Number(b.uiTokenAmount.uiAmountString || 0);
  for (const b of tx.meta?.postTokenBalances || []) if (b.mint === mint) post[b.owner] = Number(b.uiTokenAmount.uiAmountString || 0);
  return [...new Set([...Object.keys(pre), ...Object.keys(post)])].map((o) => [o, (post[o] || 0) - (pre[o] || 0)]);
};
const touchesMint = (tx, mint) => (tx.meta?.postTokenBalances || []).some((b) => b.mint === mint) && !tx.meta?.err;

async function launchFromSignatures(mint) {
  let before, sigs = [];
  for (let pages = 0; pages < SOLANA_MAX_PAGES; pages++) {
    const page = await solRpc("getSignaturesForAddress", [mint, { limit: 1000, before }]);
    sigs.push(...page);
    if (page.length < 1000) {
      const ok = sigs.filter((s) => !s.err);
      if (!ok.length) return null;
      const launchSlot = ok[ok.length - 1].slot;
      const early = ok.filter((s) => s.slot <= launchSlot + 1).reverse().slice(0, 24);
      const txs = [];
      for (const s of early) {
        const tx = await solRpc("getTransaction", [s.signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1 }]).catch(() => null);
        await sleep(120);
        if (tx?.meta) txs.push({ offset: s.slot - launchSlot, tx });
      }
      return { launchSlot, txs };
    }
    before = sigs[sigs.length - 1].signature;
  }
  return null; // too much history
}

async function blockTime(slot) {
  for (let k = 0; k < 6; k++) {
    try { return [slot + k, await solRpc("getBlockTime", [slot + k])]; }
    catch (e) { if (!/skipped|not available|cleaned up|-3200[4-9]/i.test(e.message)) throw e; }
  }
  return [slot, null];
}

async function launchFromBlocks(mint, createdSec) {
  const tip = await solRpc("getSlot", [{ commitment: "finalized" }]);
  const [, tipTime] = await blockTime(tip);
  if (!tipTime || tipTime - createdSec > 7 * 86400) return null;
  // conservative lower bound (slots are ~0.2–0.4 s); widen until it is before the creation time
  let lo = tip - Math.ceil((tipTime - createdSec) / 0.15) - 500, hi = tip;
  for (let i = 0; i < 4; i++) {
    const [, t] = await blockTime(lo);
    if (t != null && t < createdSec - 2) break;
    lo -= Math.ceil((tip - lo) * 0.5);
  }
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    const [, t] = await blockTime(mid);
    await sleep(60);
    if (t == null || t < createdSec - 2) lo = mid; else hi = mid;
  }
  // walk forward from just before the creation second until the first block that touches the mint
  const opts = { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, transactionDetails: "full", rewards: false };
  let launchSlot = null, txs = [];
  for (let s = lo - 4, scanned = 0; scanned < 40; s++, scanned++) {
    const blk = await solRpc("getBlock", [s, opts]).catch(() => null);
    await sleep(80);
    if (!blk) continue;
    const hits = blk.transactions.filter((tx) => touchesMint(tx, mint));
    if (!hits.length) { if (launchSlot != null) break; continue; }
    if (launchSlot == null) launchSlot = s;
    txs.push(...hits.map((tx) => ({ offset: s - launchSlot, tx })));
    if (s >= launchSlot + 1) break;
  }
  return launchSlot == null ? null : { launchSlot, txs };
}

async function solanaBundle(mint, { supply, creator, amm, holdersByOwner, createdSec }) {
  let launch = await launchFromSignatures(mint);
  let method = "launch-slot (signatures)";
  if (!launch && createdSec) { launch = await launchFromBlocks(mint, createdSec); method = "launch-slot (blocks)"; }
  if (!launch) {
    return { status: "unavailable", method: "launch-slot", detail: "Could not locate the launch slot (token is older than 7 days or has very deep history). Set SOLANA_RPC_URL to a dedicated RPC for deep history." };
  }
  const { launchSlot, txs } = launch;
  const buyers = new Map();
  let devTokens = 0, launcher = null;
  for (const { offset, tx } of txs) {
    const payer = tx.transaction.message.accountKeys[0]?.pubkey;
    launcher ||= payer;
    for (const [o, d] of txOwnerDeltas(tx, mint)) {
      if (d <= 0 || amm.has(o)) continue;
      if (supply && d / supply > 0.5) continue; // bonding curve / pool receiving the supply
      if (o === creator || o === launcher) { devTokens += d; continue; }
      const b = buyers.get(o) || { tokens: 0, slot: offset };
      b.tokens += d; buyers.set(o, b);
    }
  }
  const wallets = [...buyers.entries()].map(([owner, b]) => ({
    address: owner, boughtPct: supply ? round((b.tokens / supply) * 100) : null, slot: b.slot,
    holdingPct: round(holdersByOwner.get(owner) || 0),
  })).sort((a, b) => (b.boughtPct || 0) - (a.boughtPct || 0));
  const boughtPct = round(wallets.reduce((s, w) => s + (w.boughtPct || 0), 0)) || 0;
  const holdingPct = round(wallets.reduce((s, w) => s + (w.holdingPct || 0), 0)) || 0;
  const devBuyPct = supply ? round((devTokens / supply) * 100) : null;
  const devHoldingPct = launcher ? round(holdersByOwner.get(launcher) || 0) : null;
  const sameSlot = wallets.filter((w) => w.slot === 0).length;
  const detected = sameSlot >= 2 || wallets.length >= 4 || boughtPct >= 10;
  return {
    status: detected ? "detected" : "none",
    method, launchSlot, launcher,
    wallets: wallets.length, sameSlotWallets: sameSlot, boughtPct, holdingPct, devBuyPct, devHoldingPct,
    top: wallets.slice(0, 8),
    detail: detected
      ? `${wallets.length} wallet(s) bought in the launch slot or the next one (${sameSlot} in the very same slot), taking ${boughtPct}% of supply; they still hold about ${holdingPct}% among the top holders.`
      : wallets.length ? `${wallets.length} early buyer(s) took ${boughtPct}% — no bundle pattern.` : "No other wallets bought in the launch slot.",
  };
}

async function scanSolana(address, r, out, market) {
  const [rc, gp] = await Promise.all([
    settle(getJson(`https://api.rugcheck.xyz/v1/tokens/${address}/report`, {}, 20000)),
    settle(getJson(`https://api.gopluslabs.io/api/v1/solana/token_security?contract_addresses=${address}`)),
  ]);
  out.sources.push("RugCheck", "GoPlus");
  const d = rc.ok ? rc.value : null;
  const g = gp.ok ? Object.values(gp.value.result || {})[0] : null;
  // DexScreener often reports $0 for launchpad bonding curves; RugCheck sees the real pool value.
  if (market && d?.totalMarketLiquidity && !(market.liquidityUsd > 0)) market.liquidityUsd = round(d.totalMarketLiquidity, 0);
  marketChecks(r, market);
  if (!d && !g) { r.warn("warn", "No security scanner has data for this mint yet.", 15); r.check("Contract security", "unknown", rc.error || gp.error); }

  const mintAuth = d ? d.mintAuthority : g?.mintable?.status === "1" ? "active" : null;
  const freezeAuth = d ? d.freezeAuthority : g?.freezable?.status === "1" ? "active" : null;
  out.token.name ||= d?.tokenMeta?.name || g?.metadata?.name;
  out.token.symbol ||= d?.tokenMeta?.symbol || g?.metadata?.symbol;

  r.check("Mint authority", mintAuth ? "fail" : "pass", mintAuth ? "Active — supply can be inflated" : "Revoked");
  if (mintAuth) r.warn("danger", "Mint authority is NOT revoked — the dev can print unlimited tokens.", 30, 35);
  r.check("Freeze authority", freezeAuth ? "fail" : "pass", freezeAuth ? "Active — wallets can be frozen" : "Revoked");
  if (freezeAuth) r.warn("danger", "Freeze authority is NOT revoked — the dev can freeze your tokens (you can't sell).", 30, 30);

  const mutable = d ? d.tokenMeta?.mutable : g?.metadata_mutable?.status === "1";
  r.check("Metadata", mutable ? "warn" : "pass", mutable ? "Mutable" : "Immutable");
  if (mutable) r.warn("warn", "Metadata is mutable — name/logo can be changed later.", 4);
  if (g?.transfer_fee && Object.keys(g.transfer_fee).length) r.warn("danger", "Token-2022 transfer fee is enabled.", 15);
  if ((g?.transfer_hook || []).length) r.warn("danger", "Transfer hook present — custom code runs on every transfer.", 15);
  if (g?.non_transferable === 1 || g?.non_transferable === "1") r.warn("danger", "Token is non-transferable.", 60, 5);

  if (d?.rugged) r.warn("danger", "RugCheck marks this token as RUGGED.", 100, 0);
  if (d?.launchpad?.name) out.token.launchpad = d.launchpad.name;
  if (d?.token?.jup_verified) r.check("Jupiter verified", "pass", d.token.jup_strict ? "Strict list" : "Verified");

  // RugCheck risk list — avoid double counting what we already scored
  const seen = /mint authority|freeze authority|mutable metadata|low liquidity|top 10|single holder|large amount of lp unlocked|creator history/i;
  for (const risk of d?.risks || []) {
    if (seen.test(risk.name)) continue;
    r.warn(risk.level === "danger" ? "danger" : "warn", `RugCheck: ${risk.name}${risk.value ? ` (${risk.value})` : ""} — ${risk.description}`, risk.level === "danger" ? 10 : 3);
  }
  if (d) out.rugcheck = { score: d.score_normalised ?? null, rawScore: d.score ?? null };

  // liquidity lock
  const markets = d?.markets || [];
  if (markets.length) {
    const liq = markets.reduce((s, m) => s + (m.lp?.lpLockedUSD || 0), 0);
    const total = markets.reduce((s, m) => s + (m.lp?.quoteUSD || 0) + (m.lp?.baseUSD || 0), 0);
    const pct = total ? (liq / total) * 100 : markets[0].lp?.lpLockedPct ?? null;
    out.liquidity = { lockedOrBurnedPct: round(pct) };
    if (pct != null) {
      const curve = markets.every((m) => /pump_fun|bonk|launchlab|moonshot|boop/i.test(m.marketType || ""));
      if (pct < 50 && !curve && matureMarket(out.market)) r.check("LP locked / burned", "info", `${round(pct)}% (mature market)`);
      else if (pct < 50 && !curve) { r.check("LP locked / burned", "warn", `${round(pct)}%`); r.warn("warn", `Only ${round(pct)}% of liquidity is locked or burned — the dev can pull liquidity.`, 10); }
      else r.check("LP locked / burned", "pass", curve ? "Bonding curve (no LP to pull)" : `${round(pct)}%`);
    }
  }

  // holders — drop AMM / pool accounts
  const amm = new Set(Object.entries(d?.knownAccounts || {}).filter(([, v]) => /AMM|LOCKER|POOL/i.test(v.type || "")).map(([k]) => k));
  const raw = (d?.topHolders || []).map((h) => ({ address: h.owner, pct: h.pct, insider: h.insider }))
    .concat(!d ? (g?.holders || []).map((h) => ({ address: h.account, pct: num(h.percent) * 100 })) : []);
  const holders = raw.filter((h) => !amm.has(h.address));
  out.holders = { count: d?.totalHolders ?? num(g?.holder_count), top: holders.slice(0, 10).map((h) => ({ ...h, pct: round(h.pct) })) };
  out.holders.top10Pct = holderChecks(r, holders, out.holders.count);

  const creator = d?.creator || null;
  const creatorPct = creator && holders.find((h) => h.address === creator)?.pct;
  if (creatorPct > 5) r.warn(creatorPct > 15 ? "danger" : "warn", `Dev wallet still holds ${round(creatorPct)}%.`, creatorPct > 15 ? 12 : 5);

  // insiders (wallet networks linked by transfers)
  const insiders = d?.graphInsidersDetected || 0;
  const insiderHold = (d?.insiderNetworks || []).reduce((s, n) => s + (n.currentHolding || 0), 0);
  const supply = d?.token?.supply ? d.token.supply / 10 ** (d.token.decimals || 0) : num(g?.total_supply);
  const insiderPct = supply && insiderHold ? (insiderHold / 10 ** (d?.token?.decimals || 0) / supply) * 100 : null;
  out.insiders = { wallets: insiders, holdingPct: round(insiderPct) };
  if (insiders > 0 && (insiderPct == null || insiderPct >= 1)) {
    r.check("Insider wallets", insiderPct > 10 ? "fail" : "warn", `${insiders} linked wallet(s)${insiderPct != null ? ` · ${round(insiderPct)}%` : ""}`);
    r.warn(insiderPct > 10 ? "danger" : "warn", `${insiders} insider wallets are linked to each other${insiderPct != null ? `, holding ${round(insiderPct)}% of supply` : ""}.`, insiderPct > 10 ? 12 : 5);
  } else if (insiders > 0) r.check("Insider wallets", "info", `${insiders} linked wallet(s) · ${round(insiderPct)}% — negligible`);
  else if (d) r.check("Insider wallets", "pass", "None detected");

  // bundle (launch slot analysis), falling back to holder clustering
  const holdersByOwner = new Map(raw.map((h) => [h.address, h.pct]));
  const createdMs = Math.min(market?.pairCreatedAt ?? Infinity, d?.detectedAt ? Date.parse(d.detectedAt) : Infinity);
  const createdSec = isFinite(createdMs) ? Math.floor(createdMs / 1000) : null;
  const b = await settle(solanaBundle(address, { supply, creator, amm, holdersByOwner, createdSec }));
  out.sources.push("Solana RPC");
  if (b.ok) out.bundle = b.value;
  else out.bundle = { status: "unavailable", method: "launch-slot", detail: b.error };
  if (out.bundle.status !== "detected") {
    const cluster = similarHolderCluster(holders);
    if (cluster) out.bundle = { ...out.bundle, status: "suspected", clusterWallets: cluster.wallets, clusterPct: cluster.pct, detail: `${out.bundle.detail} Also: ${cluster.wallets} wallets hold near-identical amounts (${cluster.pct}%).` };
  }
  if (out.bundle.status === "detected") {
    const bad = out.bundle.holdingPct >= 10 || out.bundle.boughtPct >= 25;
    r.check("Bundle", bad ? "fail" : "warn", `${out.bundle.wallets} wallets · ${out.bundle.boughtPct}% bought · ${out.bundle.holdingPct}% still held`);
    r.warn(bad ? "danger" : "warn", `BUNDLED LAUNCH: ${out.bundle.detail}`, bad ? 18 : 8);
  } else if (out.bundle.status === "suspected") {
    r.check("Bundle", "warn", "Suspected (holder cluster)");
    r.warn("warn", `Possible bundle: ${out.bundle.detail}`, 6);
  } else if (out.bundle.status === "none") r.check("Bundle", "pass", out.bundle.detail);
  else r.check("Bundle", "unknown", out.bundle.detail);
  if (out.bundle.devBuyPct > 5) {
    const still = out.bundle.devHoldingPct || 0;
    r.warn(still > 10 ? "danger" : "warn", `Dev bought ${out.bundle.devBuyPct}% of supply at launch${still ? ` and still holds ${still}%` : " (since sold or moved)"}.`, still > 10 ? 12 : still > 3 ? 6 : 3);
  }
}

/* ------------------------------------------------------------------ entry */
export async function scanToken(addressRaw, chainHint) {
  const address = String(addressRaw || "").trim();
  const hint = resolveChain(chainHint, { required: false });
  if (!isEvm(address) && !isSolana(address) && !isStarknet(address)) throw new Error("That does not look like a contract address (EVM 0x…, Starknet 0x…, or Solana mint).");

  const out = { token: { address, chain: null }, market: null, sources: ["DexScreener"], bundle: null, holders: null };
  const r = new Report();
  const market = await dexscreener(address, hint).catch(() => null);
  let chain = hint || market?.chain || (isSolana(address) ? "solana" : isStarknet(address) ? "starknet" : null);
  if (!chain) {
    const found = await evmChainsWithCode(address);
    if (!found.length) throw new Error(`No DEX listing and no contract at this address on any supported chain (${CHAIN_IDS.join(", ")}).`);
    chain = found[0];
  }
  out.token.chain = chain;
  out.token.chainName = CHAINS[chain].name;
  if (market) { out.market = market; out.token.name = market.name; out.token.symbol = market.symbol; out.token.image = market.image; }

  if (chain === "solana") {
    await scanSolana(address, r, out, market);
  } else {
    if (market) marketChecks(r, market);
    else { r.check("Market", "fail", `No DEX pair on ${CHAINS[chain].name}`); r.warn("danger", "No trading pair found — cannot be bought or sold on a tracked DEX.", 25); }
    if (CHAINS[chain].kind === "starknet") await scanStarknet(address, r, out);
    else await scanEvm(address, chain, r, out);
  }

  const score = r.score();
  const order = { danger: 0, warn: 1, info: 2 };
  return {
    ...out,
    score,
    verdict: verdictOf(score),
    checks: r.checks,
    warnings: r.warnings.sort((a, b) => order[a.level] - order[b.level]),
    scannedAt: new Date().toISOString(),
    disclaimer: "Automated research from public data — not financial advice. A high score is not a guarantee.",
  };
}
