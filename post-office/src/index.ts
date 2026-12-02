/**
 * Relay Bus — core entry point.
 *
 * Deliberately does NOT re-export the Express router: express is an optional
 * peer dependency, and importing it here would make the core unusable for
 * anyone who hasn't installed express. The router lives at "relay-bus/express".
 */
export { RelayBus, default } from "./bus.js";
export type {
  Relay,
  RelayAck,
  RelayTask,
  RelayStatus,
  RelayPriority,
  NewRelay,
  BusOptions,
} from "./types.js";
