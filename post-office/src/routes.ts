/**
 * Relay Bus — Express router.
 *
 *   import express from "express";
 *   import { RelayBus } from "relay-bus";
 *   import { relayRouter } from "relay-bus/express";
 *
 *   const app = express();
 *   app.use(express.json());
 *   app.use("/api/relay", relayRouter(new RelayBus()));
 *
 * Routes:
 *   GET    /                 list envelopes (?to= &from= &status= &department=)
 *   GET    /unacked/:who     envelopes awaiting this agent's acknowledgement
 *   GET    /:id              read one envelope
 *   POST   /                 send an envelope
 *   POST   /:id/ack          acknowledge an envelope
 */
import { Router, type RequestHandler } from "express";
import type { RelayBus } from "./bus.js";
import type { RelayStatus, RelayPriority } from "./types.js";

const STATUSES: RelayStatus[] = ["pending", "received", "building", "shipped", "blocked"];
const PRIORITIES: RelayPriority[] = ["P0", "P1", "P2"];

export interface RouterOptions {
  /** Guard for the write routes (send + ack). Reads stay open by default. */
  authorize?: RequestHandler;
}

export function relayRouter(bus: RelayBus, options: RouterOptions = {}): Router {
  const router = Router();
  const guard: RequestHandler = options.authorize ?? ((_req, _res, next) => next());

  router.get("/", (req, res) => {
    const { to, from, status, department } = req.query as Record<string, string | undefined>;
    if (status && !STATUSES.includes(status as RelayStatus)) {
      return res.status(400).json({ error: `status must be one of: ${STATUSES.join(", ")}` });
    }
    res.json({ relays: bus.list({ to, from, department, status: status as RelayStatus | undefined }) });
  });

  router.get("/unacked/:who", (req, res) => {
    res.json({ relays: bus.unacked(req.params.who) });
  });

  router.get("/:id", (req, res) => {
    let relay;
    try {
      relay = bus.get(req.params.id);
    } catch {
      return res.status(400).json({ error: "Invalid relay id" });
    }
    if (!relay) return res.status(404).json({ error: "Relay not found" });
    res.json({ relay });
  });

  router.post("/", guard, (req, res) => {
    const b = req.body ?? {};
    const missing = ["from", "to", "title", "body", "department"].filter((k) => !b[k]);
    if (missing.length) {
      return res.status(400).json({ error: `Missing required fields: ${missing.join(", ")}` });
    }
    if (b.priority && !PRIORITIES.includes(b.priority)) {
      return res.status(400).json({ error: `priority must be one of: ${PRIORITIES.join(", ")}` });
    }
    try {
      const relay = bus.send({
        from: b.from,
        fromTitle: b.fromTitle ?? b.from,
        to: b.to,
        toTitle: b.toTitle ?? b.to,
        department: b.department,
        priority: b.priority ?? "P1",
        title: b.title,
        body: b.body,
        tasks: Array.isArray(b.tasks) ? b.tasks : [],
        specs: b.specs,
        id: b.id,
      });
      res.status(201).json({ relay });
    } catch (err: any) {
      res.status(409).json({ error: err?.message ?? "Failed to send relay" });
    }
  });

  router.post("/:id/ack", guard, (req, res) => {
    const { by, status, note } = req.body ?? {};
    if (!by) return res.status(400).json({ error: "'by' is required" });
    const next: RelayStatus = status ?? "received";
    if (!STATUSES.includes(next)) {
      return res.status(400).json({ error: `status must be one of: ${STATUSES.join(", ")}` });
    }
    let relay;
    try {
      relay = bus.ack(req.params.id, by, next, note);
    } catch {
      return res.status(400).json({ error: "Invalid relay id" });
    }
    if (!relay) return res.status(404).json({ error: "Relay not found" });
    res.json({ relay });
  });

  return router;
}

export default relayRouter;
