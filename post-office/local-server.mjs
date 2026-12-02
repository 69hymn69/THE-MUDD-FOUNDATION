/**
 * Localhost-only activation harness for Relay Bus 0.1.0.
 * Not part of the original package. Follows the README Express example.
 * Binds 127.0.0.1 only. Requires RELAY_TOKEN in the environment.
 */
import express from "express";
import { RelayBus } from "./dist/index.js";
import { relayRouter } from "./dist/routes.js";

const TOKEN = process.env.RELAY_TOKEN;
if (!TOKEN) {
  console.error("RELAY_TOKEN is required");
  process.exit(1);
}

const HOST = "127.0.0.1";
const PORT = Number(process.env.RELAY_PORT || 18787);
const inbox = process.env.RELAY_INBOX || new URL("./relays/inbox", import.meta.url).pathname;

const bus = new RelayBus({ dir: inbox });
const app = express();
app.use(express.json());
app.use("/api/relay", relayRouter(bus, {
  authorize: (req, res, next) =>
    req.headers.authorization === `Bearer ${TOKEN}`
      ? next()
      : res.status(401).json({ error: "unauthorized" }),
}));

app.listen(PORT, HOST, () => {
  console.log(`Relay Bus listening on http://${HOST}:${PORT}/api/relay`);
  console.log(`inbox: ${inbox}`);
});
