/**
 * Relay Bus — types
 *
 * An envelope is a file. That is the whole idea.
 * Agents coordinate by writing and acknowledging envelopes on shared storage,
 * so every hand-off leaves a receipt you can replay later.
 */

export type RelayStatus = "pending" | "received" | "building" | "shipped" | "blocked";

export type RelayPriority = "P0" | "P1" | "P2";

export interface RelayTask {
  id: string;
  priority: RelayPriority;
  title: string;
  detail: string;
}

export interface RelayAck {
  /** ISO-8601 timestamp of the acknowledgement. */
  at: string;
  /** Identifier of the agent or person acknowledging. */
  by: string;
  status: RelayStatus;
  note?: string;
}

export interface Relay {
  id: string;
  /** Sender id, e.g. "planner". */
  from: string;
  /** Human-readable sender label, e.g. "Planner Agent". */
  fromTitle: string;
  /** Recipient id, or a group name like "all". */
  to: string;
  toTitle: string;
  /** Free-form routing label: "IT", "BILLING", "RESEARCH", … */
  department: string;
  priority: RelayPriority;
  status: RelayStatus;
  title: string;
  body: string;
  tasks: RelayTask[];
  /** Arbitrary structured payload — the machine-readable half of the envelope. */
  specs?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  acks: RelayAck[];
}

export type NewRelay = Omit<Relay, "id" | "status" | "createdAt" | "updatedAt" | "acks"> & {
  id?: string;
  status?: RelayStatus;
};

export interface BusOptions {
  /** Directory that holds the envelopes. Default: ./relays/inbox */
  dir?: string;
}
