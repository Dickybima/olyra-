// Chronicle memory: an append-only, hash-chained log stored on disk.
// Every entry commits to the previous entry's hash, so any edit breaks verification.
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { config } from "./config.js";

const FILE = path.join(config.dataDir, "chronicles.json");
const GENESIS = "0".repeat(64);
const MAX_ENTRIES = 5000;
let cache = null;
let queue = Promise.resolve();

const hashOf = (e) =>
  crypto.createHash("sha256").update([e.index, e.ts, e.text, (e.tags || []).join(","), e.prevHash].join("|")).digest("hex");

async function load() {
  if (cache) return cache;
  try {
    cache = JSON.parse(await fs.readFile(FILE, "utf8"));
    if (!Array.isArray(cache)) cache = [];
  } catch {
    cache = [];
  }
  return cache;
}

async function save() {
  await fs.mkdir(config.dataDir, { recursive: true });
  const tmp = FILE + ".tmp";
  await fs.writeFile(tmp, JSON.stringify(cache, null, 1));
  await fs.rename(tmp, FILE);
}

export function remember(text, tags = []) {
  const run = async () => {
    const list = await load();
    if (list.length >= MAX_ENTRIES) throw new Error(`Chronicle is full (${MAX_ENTRIES} entries).`);
    const prev = list[list.length - 1];
    const entry = {
      index: list.length,
      ts: new Date().toISOString(),
      text: String(text).slice(0, 2000),
      tags: tags.map((t) => String(t).slice(0, 32)).slice(0, 8),
      prevHash: prev ? prev.hash : GENESIS,
    };
    entry.hash = hashOf(entry);
    list.push(entry);
    await save();
    return entry;
  };
  const p = queue.then(run, run);
  queue = p.catch(() => {});
  return p;
}

export async function recall(query = "", limit = 5) {
  const list = await load();
  const terms = String(query).toLowerCase().split(/\W+/).filter((w) => w.length > 1);
  if (!terms.length) return list.slice(-limit).reverse();
  return list
    .map((e) => {
      const hay = (e.text + " " + e.tags.join(" ")).toLowerCase();
      const score = terms.reduce((s, t) => s + (hay.includes(t) ? 1 : 0), 0);
      return { e, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || b.e.index - a.e.index)
    .slice(0, limit)
    .map((x) => x.e);
}

export async function verify() {
  const list = await load();
  let prevHash = GENESIS;
  for (const e of list) {
    if (e.prevHash !== prevHash || hashOf(e) !== e.hash) {
      return { ok: false, entries: list.length, brokenAt: e.index };
    }
    prevHash = e.hash;
  }
  return { ok: true, entries: list.length, head: prevHash };
}

export async function count() {
  return (await load()).length;
}
