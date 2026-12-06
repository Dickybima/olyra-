// KLIEO QUANTUM — standalone server: website + /api + /mcp on one port.
import express from "express";
import { app } from "./app.js";
import { config } from "./config.js";
import { oracleConfigured } from "./oracle.js";
import { storageKind } from "./chronicle.js";

app.use(express.static(config.publicDir, { extensions: ["html"], maxAge: "1h" }));
app.use((req, res) => res.status(404).sendFile("404.html", { root: config.publicDir }));

app.listen(config.port, config.host, () => {
  console.log(`KLIEO QUANTUM listening on http://${config.host === "0.0.0.0" ? "localhost" : config.host}:${config.port}`);
  console.log(`  MCP endpoint: /mcp  ·  Elysium RPC: ${config.elysiumRpcUrl}  ·  memory: ${storageKind()}  ·  oracle: ${oracleConfigured() ? "ready" : "not configured (set ANTHROPIC_API_KEY)"}`);
});
