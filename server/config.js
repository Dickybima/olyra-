// Runtime configuration — everything can be overridden with environment variables.
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const config = {
  root,
  publicDir: path.join(root, "public"),
  dataDir: process.env.KLIEO_DATA_DIR || path.join(root, "data"),
  port: Number(process.env.PORT || 8787),
  host: process.env.HOST || "0.0.0.0",
  // Comma-separated hostnames allowed in the Host header (DNS-rebinding protection). Empty = allow any.
  allowedHosts: (process.env.KLIEO_ALLOWED_HOSTS || "").split(",").map((s) => s.trim()).filter(Boolean),

  // Elysium network (EVM JSON-RPC). Default: Kinetiq Elysium public RPC.
  elysiumRpcUrl: process.env.ELYSIUM_RPC_URL || "https://rpc.elysium.kinetiq.xyz",
  elysiumName: process.env.ELYSIUM_NETWORK_NAME || "Elysium",
  elysiumSymbol: process.env.ELYSIUM_NATIVE_SYMBOL || "HYPE",
  elysiumExplorer: process.env.ELYSIUM_EXPLORER_URL || "",

  // Claude (the oracle). Credentials: ANTHROPIC_API_KEY or an `ant auth login` profile.
  model: process.env.KLIEO_MODEL || "claude-opus-5-5",
  effort: process.env.KLIEO_EFFORT || "low",

  // Per-IP budget for tools that call Claude (oracle / council).
  llmPerIpPer10Min: Number(process.env.KLIEO_LLM_LIMIT || 20),
};
