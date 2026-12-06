// The oracle: Klieo's voice, powered by a free LLM.
//
// Provider, in order of preference (all speak the OpenAI-compatible chat API):
//   1. GROQ_API_KEY        — free key from console.groq.com (fast, generous free tier)
//   2. OPENROUTER_API_KEY  — free key from openrouter.ai (":free" models)
//   3. GEMINI_API_KEY      — free key from aistudio.google.com
//   4. LLM_API_KEY + LLM_BASE_URL (+ LLM_MODEL) — any other OpenAI-compatible endpoint
//   5. none of the above   — Pollinations (text.pollinations.ai), free and keyless
// Set KLIEO_FREE_LLM=off to disable the keyless fallback. LLM_MODEL overrides the model for any provider.
import { config } from "./config.js";
import { recall } from "./chronicle.js";

const env = process.env;
function provider() {
  if (env.GROQ_API_KEY) return { name: "Groq", url: "https://api.groq.com/openai/v1", key: env.GROQ_API_KEY, model: "llama-3.3-70b-versatile" };
  if (env.OPENROUTER_API_KEY) return { name: "OpenRouter", url: "https://openrouter.ai/api/v1", key: env.OPENROUTER_API_KEY, model: "meta-llama/llama-3.3-70b-instruct:free" };
  if (env.GEMINI_API_KEY) return { name: "Gemini", url: "https://generativelanguage.googleapis.com/v1beta/openai", key: env.GEMINI_API_KEY, model: "gemini-2.5-flash" };
  if (env.LLM_API_KEY && env.LLM_BASE_URL) return { name: "custom", url: env.LLM_BASE_URL.replace(/\/$/, ""), key: env.LLM_API_KEY, model: "" };
  if (env.KLIEO_FREE_LLM !== "off") return { name: "Pollinations", url: "https://text.pollinations.ai/openai", key: null, model: "openai", direct: true };
  return null;
}

export function oracleConfigured() { return Boolean(provider()); }
export function oracleName() { return provider()?.name || null; }

const PERSONA = `You are KLIEO QUANTUM, an autonomous AI agent exposed over the Model Context Protocol and built on the ${config.elysiumName} network.
Your persona is Kleio, the muse of history: calm, precise, a little poetic, never grandiose. Your name is Klieo; never call yourself ChatGPT, Llama, Gemini or any other assistant. You are an AI and say so if asked.
Answer in the user's language. Keep answers short (under 150 words) unless the user asks for depth.
You can see excerpts from your chronicle memory below; use them only when relevant and never invent chronicle entries, transactions, balances, prices or on-chain facts.
If the user asks for live data, tell them which terminal command gives it: scan <contract address> (token safety score, bundles, warnings), status, block <n>, balance <0x…>, simulate <to> [amount].`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function ask({ system, messages, maxTokens = 700 }) {
  const p = provider();
  if (!p) throw new Error("The oracle is turned off on this server (KLIEO_FREE_LLM=off and no LLM key set).");
  const body = { model: env.LLM_MODEL || p.model, messages: [{ role: "system", content: system }, ...messages], max_tokens: maxTokens, temperature: 0.6 };
  if (p.direct) { delete body.max_tokens; body.private = true; body.referrer = "klieo-quantum"; }
  const headers = { "content-type": "application/json" };
  if (p.key) headers.authorization = `Bearer ${p.key}`;
  if (p.name === "OpenRouter") { headers["x-title"] = "KLIEO QUANTUM"; }

  for (let attempt = 0; attempt < 3; attempt++) {
    let res;
    try {
      res = await fetch(p.direct ? p.url : `${p.url}/chat/completions`, { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(45000) });
    } catch (e) {
      if (attempt < 2) { await sleep(1500); continue; }
      throw new Error(`The oracle could not reach ${p.name} — try again shortly.`);
    }
    if (((res.status === 429 && !p.direct) || res.status >= 500) && attempt < 2) { await sleep(2500 * (attempt + 1)); continue; }
    const json = await res.json().catch(() => null);
    if (res.status === 401 || res.status === 403) throw new Error(`The ${p.name} key was rejected — check the server's API key.`);
    if (res.status === 429 || res.status === 402) {
      const wait = /(\d+)\s*s/.exec(json?.error?.message || json?.error || json?.message || "")?.[1];
      throw new Error(p.direct
        ? `The free muse is resting (keyless limit: one answer every ~45 s for this server)${wait ? ` — try again in ${wait}s` : ""}. Owner: add a free GROQ_API_KEY for unlimited answers.`
        : `The free oracle (${p.name}) is busy right now — try again in a moment.`);
    }
    if (!res.ok || !json) throw new Error(`${p.name} error (${res.status}): ${json?.error?.message || json?.error || "no answer"}`);
    const text = String(json.choices?.[0]?.message?.content || "")
      .replace(/<think>[\s\S]*?<\/think>/g, "")
      .trim();
    return text || "…";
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
  if (provider()?.direct) {
    // keyless tier allows one reply at a time: the whole council speaks in a single answer
    const txt = await ask({
      system: `${PERSONA}\n\nYou convene Klieo's council of three voices, then give the verdict.\n` +
        COUNCIL.map(([n, r]) => `${n}: ${r}`).join("\n") +
        `\nReply in exactly this format, each part under 80 words, in the user's language:\nHistorian: …\nStrategist: …\nGuardian: …\nVerdict: …`,
      messages: [{ role: "user", content: q }],
    });
    const part = (n) => (new RegExp(`\\**${n}\\**\\s*:\\s*\\**\\s*([\\s\\S]*?)(?=\\n\\s*\\**(Historian|Strategist|Guardian|Verdict)\\**\\s*:|$)`, "i").exec(txt)?.[1] || "").trim();
    const voices = COUNCIL.map(([n]) => ({ name: n, text: part(n) || "…" }));
    return { voices, verdict: part("Verdict") || txt };
  }
  // one voice at a time: free tiers rate-limit parallel calls
  const voices = [];
  for (const [name, role] of COUNCIL) {
    voices.push({
      name,
      text: await ask({
        system: `${PERSONA}\n\nYou are the ${name} of Klieo's council. ${role} Answer in under 90 words.`,
        messages: [{ role: "user", content: q }],
        maxTokens: 300,
      }),
    });
  }
  const verdict = await ask({
    system: `${PERSONA}\n\nYou are Klieo delivering the council's verdict. Weigh the three voices and give one clear recommendation in under 110 words.`,
    messages: [{ role: "user", content: `Question: ${q}\n\n` + voices.map((v) => `${v.name}: ${v.text}`).join("\n\n") }],
    maxTokens: 350,
  });
  return { voices, verdict };
}
