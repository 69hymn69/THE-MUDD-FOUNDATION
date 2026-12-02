/**
 * Relay Bus — the core.
 *
 * Envelopes are JSON files in one directory. Nothing else is required:
 * no broker, no database, no daemon. If that directory is a git repo,
 * you get history, review, and rollback for free — and any machine that
 * can clone it is on the bus.
 */
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { Relay, RelayStatus, NewRelay, BusOptions } from "./types.js";

const ID_SAFE = /^[A-Za-z0-9._-]+$/;

export class RelayBus {
  readonly dir: string;

  constructor(options: BusOptions = {}) {
    this.dir = options.dir ?? path.join(process.cwd(), "relays", "inbox");
  }

  private ensureDir(): void {
    fs.mkdirSync(this.dir, { recursive: true });
  }

  /**
   * Resolve an envelope id to a path, refusing anything that could escape
   * the inbox directory. Ids arrive from HTTP, so this is a hard boundary.
   */
  private pathFor(id: string): string {
    if (!ID_SAFE.test(id)) {
      throw new Error(`Invalid relay id: ${JSON.stringify(id)}`);
    }
    const full = path.join(this.dir, `${id}.json`);
    const rel = path.relative(this.dir, full);
    if (rel.startsWith("..") || path.isAbsolute(rel)) {
      throw new Error(`Invalid relay id: ${JSON.stringify(id)}`);
    }
    return full;
  }

  /** Write atomically so a reader never sees a half-written envelope. */
  private write(id: string, relay: Relay): void {
    this.ensureDir();
    const target = this.pathFor(id);
    const tmp = `${target}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(relay, null, 2));
    fs.renameSync(tmp, target);
  }

  /** List envelopes, newest first. Corrupt files are skipped, never thrown. */
  list(filter: { to?: string; from?: string; status?: RelayStatus; department?: string } = {}): Relay[] {
    this.ensureDir();
    const out: Relay[] = [];
    for (const file of fs.readdirSync(this.dir)) {
      if (!file.endsWith(".json")) continue;
      let relay: Relay;
      try {
        relay = JSON.parse(fs.readFileSync(path.join(this.dir, file), "utf8")) as Relay;
      } catch {
        continue;
      }
      if (filter.to && relay.to !== filter.to) continue;
      if (filter.from && relay.from !== filter.from) continue;
      if (filter.status && relay.status !== filter.status) continue;
      if (filter.department && relay.department !== filter.department) continue;
      out.push(relay);
    }
    return out.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  }

  get(id: string): Relay | null {
    const p = this.pathFor(id);
    if (!fs.existsSync(p)) return null;
    try {
      return JSON.parse(fs.readFileSync(p, "utf8")) as Relay;
    } catch {
      return null;
    }
  }

  /** Send an envelope. Refuses to overwrite an existing id. */
  send(input: NewRelay): Relay {
    const now = new Date().toISOString();
    const id = input.id ?? `relay_${now.slice(0, 10).replace(/-/g, "")}_${randomUUID().slice(0, 8)}`;

    if (fs.existsSync(this.pathFor(id))) {
      throw new Error(`Relay already exists: ${id}. Envelopes are never overwritten.`);
    }

    const relay: Relay = {
      id,
      from: input.from,
      fromTitle: input.fromTitle,
      to: input.to,
      toTitle: input.toTitle,
      department: input.department,
      priority: input.priority,
      status: input.status ?? "pending",
      title: input.title,
      body: input.body,
      tasks: input.tasks ?? [],
      specs: input.specs,
      createdAt: now,
      updatedAt: now,
      acks: [],
    };
    this.write(id, relay);
    return relay;
  }

  /**
   * Acknowledge an envelope. Acks append — they never replace prior ones,
   * so the full chain of who-touched-what stays readable.
   */
  ack(id: string, by: string, status: RelayStatus, note?: string): Relay | null {
    const relay = this.get(id);
    if (!relay) return null;
    const at = new Date().toISOString();
    relay.status = status;
    relay.updatedAt = at;
    relay.acks = [...(relay.acks ?? []), { at, by, status, note }];
    this.write(id, relay);
    return relay;
  }

  /** Envelopes addressed to `who` that they have not acknowledged yet. */
  unacked(who: string): Relay[] {
    return this.list({ to: who }).filter((r) => !(r.acks ?? []).some((a) => a.by === who));
  }

  /** Render an envelope as plain text — for a chat surface, a log, or an email. */
  format(relay: Relay): string {
    const tasks = (relay.tasks ?? []).map((t) => `• [${t.priority}] ${t.title}: ${t.detail}`);
    return [
      `RELAY · ${relay.department} · ${relay.fromTitle} → ${relay.toTitle}`,
      `${relay.id} · ${relay.priority} · ${relay.status}`,
      "",
      relay.title,
      "",
      relay.body,
      ...(tasks.length ? ["", "TASKS:", ...tasks] : []),
      "",
      `Ack: POST /api/relay/${relay.id}/ack`,
    ].join("\n");
  }
}

export default RelayBus;
