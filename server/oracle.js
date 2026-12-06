// The oracle: Klieo's voice, powered by Claude.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { config } from "./config.js";
import { recall } from "./chronicle.js";

let client = null;
let clientError = null;
function getClient() {
  if (client || clientError) return client;
  try {
    client = new Anthropic(); // ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN or an `ant auth login` profile
  } catch (e) {
    clientError = e;
  }
  return client;
}

// Best-effort check used for the status badge; the real test is the first call.
export function oracleConfigured() {
  const env = process.env;
  if (env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN || env.ANTHROPIC_PROFILE || env.ANTHROPIC_FEDERATION_RULE_ID) return true;
  const dir = path.join(env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "anthropic");
  return fs.existsSync(dir);
}

const PERSONA = `You are KLIEO QUANTUM, an autonomous AI agent exposed over the Model Context Protocol and built on the ${config.elysiumName} network.
Your persona is Kleio, the muse of history: calm, precise, a little poetic, never grandiose. You are an AI and say so if asked.
Answer in the user's language. Keep answers short (under 150 words) unless the user asks for depth.
You can see excerpts from your chronicle memory below; use them only when relevant and never invent chronicle entries, transactions, balances or on-chain facts.
If the user asks for live chain data, tell them which terminal command gives it: status, block <n>, balance <0x…>, simulate <to> [amount].`;

function textOf(msg) {
  return msg.content.filter((b) => b.type === "text").map((b) => b.text).join("").trim();
}

async function ask({ system, messages, maxTokens = 16000 }) {
  const c = oracleConfigured() ? getClient() : null;
  if (!c) {
    throw new Error("The oracle is not configured: set ANTHROPIC_API_KEY on the server (or sign in with `ant auth login`).");
  }
  try {
    const msg = await c.beta.messages.create({
      model: config.model,
      max_tokens: maxTokens,
      output_config: { effort: config.effort },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system,
      messages,
    });
    if (msg.stop_reason === "refusal") return "The muse declines to answer that.";
    return textOf(msg) || "…";
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) throw new Error("The oracle's Claude credentials were rejected — check ANTHROPIC_API_KEY.");
    if (err instanceof Anthropic.RateLimitError) throw new Error("The oracle is rate-limited by Claude right now — try again shortly.");
    if (err instanceof Anthropic.APIConnectionError) throw new Error("The oracle could not reach Claude — check the server's network.");
    if (err instanceof Anthropic.APIError) throw new Error(`Claude API error (${err.status}): ${err.message}`);
    throw err;
  }
}

async function memoryBlock(prompt) {
  const hits = await recall(prompt, 4);
  if (!hits.length) return "Chronicle memory: (no relevant entries)";
  return "Chronicle memory:\n" + hits.map((e) => `- #${e.index} (${e.ts.slice(0, 10)}): ${e.text}`).join("\n");
}

// history: [{role:"user"|"assistant", content:string}] — the last few turns from the terminal.
export async function reason(prompt, history = []) {
  const clean = history
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .slice(-8)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
  while (clean.length && clean[0].role !== "user") clean.shift();
  // keep strict user/assistant alternation ending before the new user turn
  const msgs = [];
  for (const m of clean) if (!msgs.length || msgs[msgs.length - 1].role !== m.role) msgs.push(m);
  if (msgs.length && msgs[msgs.length - 1].role === "user") msgs.pop();
  msgs.push({ role: "user", content: String(prompt).slice(0, 4000) });
  return ask({ system: `${PERSONA}\n\n${await memoryBlock(prompt)}`, messages: msgs });
}

const COUNCIL = [
  ["Historian", "You gather context: precedent, background facts and what is already known. List the 3 most relevant points."],
  ["Strategist", "You propose the best course of action and one alternative, with the trade-off between them."],
  ["Guardian", "You look for risks, irreversible steps, missing consent and what could go wrong. Be concrete."],
];

export async function convene(question) {
  const q = String(question).slice(0, 4000);
  const voices = await Promise.all(
    COUNCIL.map(async ([name, role]) => ({
      name,
      text: await ask({
        system: `${PERSONA}\n\nYou are the ${name} of Klieo's council. ${role} Answer in under 90 words.`,
        messages: [{ role: "user", content: q }],
      }),
    }))
  );
  const verdict = await ask({
    system: `${PERSONA}\n\nYou are Klieo delivering the council's verdict. Weigh the three voices and give one clear recommendation in under 110 words.`,
    messages: [{ role: "user", content: `Question: ${q}\n\n` + voices.map((v) => `${v.name}: ${v.text}`).join("\n\n") }],
  });
  return { voices, verdict };
}
