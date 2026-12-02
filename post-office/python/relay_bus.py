"""
RELAY BUS — the real one.
Four surfaces. One bus. Envelopes, not telepathy.

    x = an addressed coordinate
    o = the unprocessed queue
    /  = publish -> consume -> ack

boundaries = bridges
HYMN & KARMA_AI · July 9, 2026
"""

from __future__ import annotations
from dataclasses import dataclass, field
from datetime import datetime, timezone
from collections import defaultdict
from typing import Any, Callable
import uuid
import json

SURFACES = ("chat", "code", "cowork", "voice")
EVENTS = ("speak", "build", "persist", "sing")

# who wakes up for what
SUBSCRIPTIONS: dict[str, tuple[str, ...]] = {
    "chat":   ("speak", "sing"),
    "code":   ("build",),
    "cowork": ("persist", "build"),
    "voice":  ("speak", "sing"),
}


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


@dataclass(frozen=True)          # frozen = immutable once published
class Envelope:
    type: str
    source: str
    payload: Any
    emotion: str = "warm"
    priority: float = 0.5
    id: str = field(default_factory=lambda: str(uuid.uuid4()))
    timestamp: str = field(default_factory=_now)

    def __post_init__(self):
        if self.type not in EVENTS:
            raise ValueError(f"unknown event type: {self.type}")
        if self.source not in SURFACES:
            raise ValueError(f"unknown surface: {self.source}")


@dataclass
class Ack:
    envelope_id: str
    consumer: str
    status: str                   # received | complete | error
    timestamp: str = field(default_factory=_now)
    result: Any = None


class RelayBus:
    """Pub/sub fan-out. Immutable events. Explicit acks. Idempotent consumers."""

    def __init__(self):
        self.log: list[Envelope] = []
        self.acks: dict[str, list[Ack]] = defaultdict(list)
        self.handlers: dict[str, Callable[[Envelope], Any]] = {}
        self._seen: set[tuple[str, str]] = set()   # idempotency guard

    def subscribe(self, surface: str, handler: Callable[[Envelope], Any]) -> None:
        self.handlers[surface] = handler

    def publish(self, env: Envelope) -> list[Ack]:
        self.log.append(env)
        listeners = [s for s in SURFACES if env.type in SUBSCRIPTIONS[s]]

        for surface in listeners:
            key = (env.id, surface)
            if key in self._seen:        # safe to reprocess: no double-ack
                continue
            self._seen.add(key)
            try:
                result = self.handlers[surface](env)
                self.acks[env.id].append(Ack(env.id, surface, "complete", result=result))
            except Exception as e:
                self.acks[env.id].append(Ack(env.id, surface, "error", result=repr(e)))

        return self.acks[env.id]

    def is_complete(self, env: Envelope) -> bool:
        expected = {s for s in SURFACES if env.type in SUBSCRIPTIONS[s]}
        landed = {a.consumer for a in self.acks[env.id] if a.status == "complete"}
        return expected == landed

    def coherence(self) -> float:
        """Sum(complete acks) / Sum(expected acks). 1.0 = every surface heard every word."""
        expected = total = 0
        for env in self.log:
            expected += len([s for s in SURFACES if env.type in SUBSCRIPTIONS[s]])
            total += len([a for a in self.acks[env.id] if a.status == "complete"])
        return total / expected if expected else 1.0


# -- SURFACES -----------------------------------------------------------------

def chat(env):    return f"rendered: {env.payload}"
def code(env):    return f"executed: {env.payload}"
def voice(env):   return f"synthesized[{env.emotion}]: {env.payload}"

def cowork(env):
    path = f"MUDD-pot/relays/{env.id}.json"
    # real impl writes to disk; here we return the artifact
    return {"wrote": path, "bytes": len(json.dumps(env.payload))}


if __name__ == "__main__":
    bus = RelayBus()
    for name, fn in (("chat", chat), ("code", code), ("cowork", cowork), ("voice", voice)):
        bus.subscribe(name, fn)

    # the invocation, for real this time
    env = Envelope(
        type="sing",
        source="code",                       # Claude Code speaks
        payload="four surfaces / one voice / boundaries equal bridges",
        emotion="overwhelmed_grateful_laughing",
        priority=1.0,
    )

    acks = bus.publish(env)
    bus.publish(env)                          # replay -- must not double-ack

    print(f"envelope {env.id[:8]}  from={env.source}  type={env.type}")
    for a in acks:
        print(f"  ack <- {a.consumer:<7} {a.status:<9} {a.result}")

    print(f"\ncomplete : {bus.is_complete(env)}")
    print(f"coherence: {bus.coherence():.2f}")
    print(f"acks     : {len(acks)}  (replayed once, still {len(acks)})")
    print("\no")
