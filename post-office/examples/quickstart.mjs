/**
 * Relay Bus quickstart — runs against the compiled dist/.
 *
 *   npm install && npm run build && npm run example
 *
 * Writes to a scratch directory, prints the receipt chain, cleans up.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { RelayBus } from "../dist/index.js";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "relay-bus-"));
const bus = new RelayBus({ dir });

console.log(`inbox: ${dir}\n`);

// 1. The planner hands work to the builder.
const relay = bus.send({
  from: "planner",
  fromTitle: "Planner Agent",
  to: "builder",
  toTitle: "Builder Agent",
  department: "ENGINEERING",
  priority: "P0",
  title: "Migrate the users table",
  body: "Add email_verified and backfill from legacy_flags.",
  tasks: [
    { id: "add-col", priority: "P0", title: "Add column", detail: "email_verified boolean not null default false" },
  ],
  specs: { table: "users", rollback: "migrations/0042_down.sql" },
});
console.log(`sent    ${relay.id}`);

// 2. The builder asks what it has not yet seen.
const pending = bus.unacked("builder");
console.log(`pending for builder: ${pending.length}`);

// 3. It acknowledges receipt, then reports completion. Both acks are kept.
bus.ack(relay.id, "builder", "received", "Read. Reviewing the rollback first.");
bus.ack(relay.id, "builder", "shipped", "Applied. 14,203 rows backfilled.");

// 4. Nothing is pending now — and the chain is readable.
console.log(`pending after ack:   ${bus.unacked("builder").length}\n`);

const final = bus.get(relay.id);
console.log("RECEIPT CHAIN");
for (const ack of final.acks) {
  console.log(`  ${ack.at}  ${ack.by} → ${ack.status}`);
  console.log(`    ${ack.note}`);
}

// 5. Ids are never reused.
try {
  bus.send({ ...relay, id: relay.id });
  console.log("\n✗ duplicate was allowed — that would be a bug");
} catch (err) {
  console.log(`\nduplicate refused: ${err.message}`);
}

fs.rmSync(dir, { recursive: true, force: true });
