// Chronicle memory: an append-only, hash-chained log.
// Every entry commits to the previous entry's hash, so any edit breaks verification.
//
// Storage, in order of preference:
//   1. Redis over REST (Upstash / Vercel Marketplace): UPSTASH_REDIS_REST_URL + _TOKEN, or KV_REST_API_URL + _TOKEN
//   2. A JSON file in KLIEO_DATA_DIR (default ./data) — for a normal server
//   3. On Vercel without Redis: /tmp (works, but is wiped when the function instance is recycled)
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { config } from "./config.js";

const GENESIS = "0".repeat(64);
const MAX_ENTRIES = 5000;
const KEY = process.env.KLIEO_REDIS_KEY || "klieo:chronicle";

const hashOf = (e) =>
  crypto.createHash("sha256").update([e.index, e.ts, e.text, (e.tags || []).join(","), e.prevHash].join("|")).digest("hex");

/* ---------- Redis REST store ---------- */
const REDIS_URL = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const REDIS_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;

async function redis(...cmd) {
  const res = await fetch(REDIS_URL, {
    method: "POST",
    headers: { authorization: `Bearer ${REDIS_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify(cmd),
    signal: AbortSignal.timeout(8000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) throw new Error(`Chronicle store error: ${json.error || res.status}`);
  return json.result;
}

// Append atomically: the script reads the tail, checks it is the expected one, then pushes.
const APPEND_LUA = `
local last = redis.call('LINDEX', KEYS[1], -1)
local lastHash = '${GENESIS}'
if last then lastHash = cjson.decode(last).hash end
if lastHash ~= ARGV[2] then return 0 end
redis.call('RPUSH', KEYS[1], ARGV[1])
return 1`;

const redisStore = {
  kind: "redis",
  async all() { return (await redis("LRANGE", KEY, "0", "-1")).map((s) => JSON.parse(s)); },
  async last() { const s = await redis("LINDEX", KEY, "-1"); return s ? JSON.parse(s) : null; },
  async count() { return Number(await redis("LLEN", KEY)); },
  async append(entry) { return Number(await redis("EVAL", APPEND_LUA, "1", KEY, JSON.stringify(entry), entry.prevHash)) === 1; },
};

/* ---------- File store ---------- */
const onVercel = Boolean(process.env.VERCEL);
const dir = process.env.KLIEO_DATA_DIR || (onVercel ? "/tmp/klieo" : config.dataDir);
const FILE = path.join(dir, "chronicles.json");
let cache = null;

async function loadFile() {
  if (cache) return cache;
  try { cache = JSON.parse(await fs.readFile(FILE, "utf8")); if (!Array.isArray(cache)) cache = []; } catch { cache = []; }
  return cache;
}
const fileStore = {
  kind: onVercel ? "ephemeral" : "file",
  async all() { return loadFile(); },
  async last() { const l = await loadFile(); return l[l.length - 1] || null; },
  async count() { return (await loadFile()).length; },
  async append(entry) {
    const l = await loadFile();
    if ((l[l.length - 1]?.hash || GENESIS) !== entry.prevHash) return false;
    l.push(entry);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(FILE + ".tmp", JSON.stringify(l, null, 1));
    await fs.rename(FILE + ".tmp", FILE);
    return true;
  },
};

const store = REDIS_URL && REDIS_TOKEN ? redisStore : fileStore;
export const storageKind = () => store.kind;

let queue = Promise.resolve();
export function remember(text, tags = []) {
  const run = async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      const n = await store.count();
      if (n >= MAX_ENTRIES) throw new Error(`Chronicle is full (${MAX_ENTRIES} entries).`);
      const prev = await store.last();
      const entry = {
        index: prev ? prev.index + 1 : 0,
        ts: new Date().toISOString(),
        text: String(text).slice(0, 2000),
        tags: tags.map((t) => String(t).slice(0, 32)).slice(0, 8),
        prevHash: prev ? prev.hash : GENESIS,
      };
      entry.hash = hashOf(entry);
      if (await store.append(entry)) return entry;
    }
    throw new Error("The chronicle is busy — try again.");
  };
  const p = queue.then(run, run);
  queue = p.catch(() => {});
  return p;
}

export async function recall(query = "", limit = 5) {
  const list = await store.all();
  const terms = String(query).toLowerCase().split(/\W+/).filter((w) => w.length > 1);
  if (!terms.length) return list.slice(-limit).reverse();
  return list
    .map((e) => {
      const hay = (e.text + " " + e.tags.join(" ")).toLowerCase();
      return { e, score: terms.reduce((s, t) => s + (hay.includes(t) ? 1 : 0), 0) };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || b.e.index - a.e.index)
    .slice(0, limit)
    .map((x) => x.e);
}

export async function verify() {
  const list = await store.all();
  let prevHash = GENESIS;
  for (const e of list) {
    if (e.prevHash !== prevHash || hashOf(e) !== e.hash) return { ok: false, entries: list.length, brokenAt: e.index };
    prevHash = e.hash;
  }
  return { ok: true, entries: list.length, head: list.length ? prevHash : null, storage: store.kind };
}

export const count = () => store.count();
