import { afterEach, describe, expect, it } from "vitest";

import { MAX_PLAYERS } from "@algo-arena/shared";

import { snapshotRoom } from "../src/room.js";
import type { Room } from "../src/room.js";
import { RoomManager } from "../src/roomManager.js";
import type { Identity, RoomClosedReason } from "../src/roomManager.js";

interface ClosedEvent {
  code: string;
  memberIds: string[];
  reason: RoomClosedReason;
}

interface Harness {
  manager: RoomManager;
  states: Room[];
  closed: ClosedEvent[];
  advance: (ms: number) => void;
}

const managers: RoomManager[] = [];

function makeManager(
  options: {
    codeFactory?: () => string;
    roomIdleTimeoutMs?: number;
  } = {},
): Harness {
  let now = 1_000;
  const states: Room[] = [];
  const closed: ClosedEvent[] = [];
  const manager = new RoomManager({
    hooks: {
      onRoomState: (room) => states.push(room),
      onRoomClosed: (code, memberIds, reason) => closed.push({ code, memberIds, reason }),
    },
    reconnectGraceMs: 10_000,
    roomIdleTimeoutMs: options.roomIdleTimeoutMs ?? 1_000,
    now: () => now,
    codeFactory: options.codeFactory,
  });
  managers.push(manager);
  return {
    manager,
    states,
    closed,
    advance: (ms) => {
      now += ms;
    },
  };
}

let sequence = 0;
function identity(name: string): Identity {
  sequence += 1;
  return { userId: `u_${sequence}`, name, isGuest: true };
}

afterEach(() => {
  for (const manager of managers.splice(0)) manager.destroy();
});

describe("RoomManager", () => {
  it("creates a lobby and joins players into the next free seat", () => {
    const { manager } = makeManager();
    const a = identity("Ada");
    const created = manager.createRoom(a);
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    expect(created.room.code).toHaveLength(6);
    expect(created.room.revision).toBe(1);
    expect(created.room.hostId).toBe(a.userId);

    const b = identity("Grace");
    const joined = manager.joinRoom(b, created.room.code.toLowerCase());
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;

    expect(joined.room.revision).toBe(2);
    const snapshot = snapshotRoom(joined.room, 0);
    expect(snapshot.players.map((player) => player.name)).toEqual(["Ada", "Grace"]);
    expect(snapshot.allReady).toBe(false);
  });

  it("retries room-code collisions", () => {
    const codes = ["AAAAAA", "AAAAAA", "BBBBBB"];
    let index = 0;
    const { manager } = makeManager({
      codeFactory: () => codes[Math.min(index++, codes.length - 1)] ?? "CCCCCC",
    });

    const first = manager.createRoom(identity("A"));
    const second = manager.createRoom(identity("B"));
    expect(first.ok && first.room.code).toBe("AAAAAA");
    expect(second.ok && second.room.code).toBe("BBBBBB");
  });

  it("enforces capacity and membership rules", () => {
    const { manager } = makeManager();
    const host = identity("P1");
    const created = manager.createRoom(host);
    if (!created.ok) throw new Error("room not created");

    for (let index = 2; index <= MAX_PLAYERS; index += 1) {
      expect(manager.joinRoom(identity(`P${index}`), created.room.code).ok).toBe(true);
    }
    const overflow = manager.joinRoom(identity("P5"), created.room.code);
    expect(overflow).toMatchObject({ ok: false, error: "room_full" });

    expect(manager.createRoom(host)).toMatchObject({ ok: false, error: "already_in_room" });
    expect(manager.quickMatch(host)).toMatchObject({ ok: true });
    expect(snapshotRoom(created.room, 0).players).toHaveLength(MAX_PLAYERS);
  });

  it("reports allReady only with four connected, ready players", () => {
    const { manager } = makeManager();
    const players = [identity("P1"), identity("P2"), identity("P3"), identity("P4")];
    const host = players[0];
    if (!host) throw new Error("missing host");
    const created = manager.createRoom(host);
    if (!created.ok) throw new Error("room not created");
    for (const player of players.slice(1)) {
      manager.joinRoom(player, created.room.code);
    }

    players.forEach((player, index) => {
      manager.setReady(player, index < 3);
    });
    expect(snapshotRoom(created.room, 0).allReady).toBe(false);

    const last = players[3];
    if (!last) throw new Error("missing player");
    manager.setReady(last, true);
    expect(snapshotRoom(created.room, 0).allReady).toBe(true);

    manager.markDisconnected(last.userId);
    expect(snapshotRoom(created.room, 0).allReady).toBe(false);
  });

  it("prefers a connected player when electing a new host", () => {
    const { manager } = makeManager();
    const a = identity("A");
    const b = identity("B");
    const c = identity("C");
    const created = manager.createRoom(a);
    if (!created.ok) throw new Error("room not created");
    manager.joinRoom(b, created.room.code);
    manager.joinRoom(c, created.room.code);

    manager.markDisconnected(b.userId);
    manager.leave(a.userId);

    const room = manager.getRoom(created.room.code);
    expect(room?.hostId).toBe(c.userId);
    expect(snapshotRoom(room as Room, 0).players).toHaveLength(2);
  });

  it("quick-matches into the fullest joinable lobby", () => {
    const { manager } = makeManager();
    const a = identity("A");
    const b = identity("B");
    const c = identity("C");
    const d = identity("D");

    const first = manager.createRoom(a);
    const second = manager.createRoom(b);
    if (!first.ok || !second.ok) throw new Error("rooms not created");
    manager.joinRoom(c, first.room.code);

    const matched = manager.quickMatch(d);
    expect(matched.ok).toBe(true);
    if (matched.ok) expect(matched.room.code).toBe(first.room.code);
  });

  it("closes stale lobbies and notifies members", () => {
    const { manager, closed, advance } = makeManager({ roomIdleTimeoutMs: 1_000 });
    const a = identity("A");
    const created = manager.createRoom(a);
    if (!created.ok) throw new Error("room not created");

    advance(999);
    expect(manager.cleanup()).toBe(0);
    advance(1);
    expect(manager.cleanup()).toBe(1);

    expect(closed).toHaveLength(1);
    expect(closed[0]).toMatchObject({
      code: created.room.code,
      memberIds: [a.userId],
      reason: "stale",
    });
    expect(manager.stats().rooms).toBe(0);
  });

  it("does not idle-close a room that is mid-match", () => {
    const { manager, advance } = makeManager({ roomIdleTimeoutMs: 100 });
    const a = identity("A");
    const created = manager.createRoom(a);
    if (!created.ok) throw new Error("room not created");

    created.room.phase = "playing";
    advance(10_000);
    expect(manager.cleanup()).toBe(0);
  });

  it("removes empty rooms immediately and treats leave as idempotent", () => {
    const { manager } = makeManager();
    const a = identity("A");
    const created = manager.createRoom(a);
    if (!created.ok) throw new Error("room not created");

    expect(manager.leave(a.userId)).not.toBeNull();
    expect(manager.leave(a.userId)).toBeNull();
    expect(manager.stats().rooms).toBe(0);
  });
});
