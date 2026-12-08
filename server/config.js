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

  // Chain RPCs live in chains.js (override with RPC_<CHAIN>=url1,url2).

};
