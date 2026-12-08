import { afterEach, describe, expect, it } from "vitest";

import { MAX_LIVES, PROTOCOL_VERSION, ROUND_KINDS } from "@algo-arena/shared";
import type { MazePuzzle, RoundStartMessage, ServerMessage } from "@algo-arena/shared";

import { defaultMatchSeed } from "../src/matchEngine.js";
import { MemoryPersistence } from "../src/persistence.js";
import { generateMazePuzzle } from "../src/rounds/maze.js";
import { TestClient, connectGuest } from "./helpers/testClient.js";
import type { GuestClient } from "./helpers/testClient.js";
import { startTestServer } from "./helpers/testServer.js";
import type { TestServer } from "./helpers/testServer.js";

const clients: TestClient[] = [];
let server: TestServer | null = null;

async function setup(overrides: Parameters<typeof startTestServer>[0] = {}): Promise<TestServer> {
  server = await startTestServer({
    matchCountdownMs: 10,
    matchRoundEndMs: 10,
    ...overrides,
  });
  return server;
}

function track<T extends TestClient>(client: T): T {
  clients.push(client);
  return client;
}

afterEach(async () => {
  for (const client of clients.splice(0)) client.terminate();
  if (server) await server.game.close();
  server = null;
});

interface Crew {
  code: string;
  guests: GuestClient[];
}

async function connectAccount(url: string, name: string, email: string): Promise<GuestClient> {
  const client = await TestClient.connect(url);
  client.send({
    v: PROTOCOL_VERSION,
    type: "auth",
    name,
    email,
    password: "match-password",
  });
  const session = await client.next("session");
  return { client, session, userId: session.user.id };
}

async function joinCrew(
  url: string,
  count: number,
  connect: (target: string, index: number) => Promise<GuestClient> = (target, index) =>
    connectGuest(target, `P${index + 1}`),
): Promise<Crew> {
  const guests: GuestClient[] = [];
  for (let index = 0; index < count; index += 1) {
    const guest = await connect(url, index);
    track(guest.client);
    guests.push(guest);
  }

  const host = guests[0];
  if (!host) throw new Error("joinCrew requires at least one player");
  host.client.send({ v: PROTOCOL_VERSION, type: "createRoom" });
  const created = await host.client.next("roomState");
  const code = created.room?.code;
  if (!code) throw new Error("room was not created");

  for (let index = 1; index < count; index += 1) {
    const joiner = guests[index];
    if (!joiner) continue;
    joiner.client.send({ v: PROTOCOL_VERSION, type: "joinRoom", code });
    await Promise.all(guests.slice(0, index + 1).map((guest) => guest.client.next("roomState")));
  }

  return { code, guests };
}

async function readyUp(guests: GuestClient[]): Promise<void> {
  for (const guest of guests) {
    guest.client.send({ v: PROTOCOL_VERSION, type: "ready", ready: true });
    await Promise.all(guests.map((member) => member.client.next("roomState")));
  }
}

async function startReadyMatch(
  overrides: Parameters<typeof startTestServer>[0] = {},
): Promise<{ testServer: TestServer; code: string; guests: GuestClient[] }> {
  const testServer = await setup(overrides);
  const { code, guests } = await joinCrew(testServer.url, 4);
  await readyUp(guests);
  return { testServer, code, guests };
}

function mazeFrom(start: RoundStartMessage): MazePuzzle {
  return start.puzzle as unknown as MazePuzzle;
}

function solutionFor(code: string): number[] {
  const generated = generateMazePuzzle(defaultMatchSeed(code, 0, "maze"), 2);
  expect(generated.puzzle.algorithm).toBeDefined();
  return generated.solution.order;
}

async function submit(
  guest: GuestClient,
  roundId: string,
  move: unknown,
): Promise<Extract<ServerMessage, { type: "moveResult" }>> {
  guest.client.send({ v: PROTOCOL_VERSION, type: "submitMove", roundId, move });
  return guest.client.next("moveResult", 2_000);
}

async function firstRound(guests: GuestClient[]): Promise<RoundStartMessage> {
  const host = guests[0];
  if (!host) throw new Error("missing host");
  return host.client.waitForNext(
    (message) => message.type === "roundStart" && message.roundIndex === 0,
    "round 1 start",
    3_000,
  ) as Promise<RoundStartMessage>;
}

function playerIn(message: Extract<ServerMessage, { type: "scoreUpdate" }>, userId: string) {
  const player = message.players.find((entry) => entry.id === userId);
  if (!player) throw new Error("player missing from scoreUpdate");
  return player;
}

describe("match lifecycle", () => {
  it("plays five rounds and ends with standings and rating deltas", async () => {
    const { guests } = await startReadyMatch({ matchRoundTimeLimitMs: 50 });
    const host = guests[0];
    if (!host) throw new Error("missing host");

    for (let index = 0; index < ROUND_KINDS.length; index += 1) {
      const start = await host.client.next("roundStart", 3_000);
      expect(start.roundIndex).toBe(index);
      expect(start.kind).toBe(ROUND_KINDS[index]);
      expect(start.roundId).toMatch(/^[A-Z0-9]{6}-R[1-5]$/);
      expect(start.endsAt).toBeGreaterThanOrEqual(start.startsAt);
      expect(start.timeLimitMs).toBe(50);

      const end = await host.client.next("roundEnd", 3_000);
      expect(end.roundIndex).toBe(index);
      expect(end.kind).toBe(ROUND_KINDS[index]);
      expect(end.standings).toHaveLength(4);
      if (index < ROUND_KINDS.length - 1) {
        expect(end.nextRoundStartsAt).not.toBeNull();
      } else {
        expect(end.nextRoundStartsAt).toBeNull();
      }
    }

    const final = await host.client.next("matchEnd", 3_000);
    expect(final.standings).toHaveLength(4);
    expect(final.standings.map((standing) => standing.placement)).toEqual([1, 2, 3, 4]);
    expect(final.ratingDeltas).toHaveLength(4);

    const deltaFor = new Map(final.ratingDeltas.map((entry) => [entry.playerId, entry.delta]));
    // Equal-rating Elo: pairwise K=32, rounded and zero-sum adjusted.
    expect(guests.map((guest) => deltaFor.get(guest.userId))).toEqual([16, 5, -5, -16]);
    expect(final.ratingDeltas.reduce((sum, entry) => sum + entry.delta, 0)).toBe(0);

    const ended = await host.client.waitFor(
      (message) => message.type === "roomState" && message.room?.phase === "matchEnd",
      "matchEnd room state",
    );
    if (ended.type !== "roomState" || !ended.room) throw new Error("missing room");
    expect(ended.room.round).toBeNull();
    expect(ended.room.players.every((player) => player.placement !== null)).toBe(true);
    expect(ended.room.players.every((player) => player.lives === MAX_LIVES)).toBe(true);
    expect(guests.every((guest) => guest.client.protocolErrors.length === 0)).toBe(true);
  });

  it("resyncs the active round and score after a reconnect", async () => {
    const { testServer, guests } = await startReadyMatch({ matchRoundTimeLimitMs: 2_000 });
    const [actor] = guests;
    if (!actor) throw new Error("missing actor");

    const start = await firstRound(guests);
    const puzzle = mazeFrom(start);
    const first = await submit(actor, start.roundId, { node: puzzle.start });
    expect(first.ok).toBe(true);
    await actor.client.next("scoreUpdate", 2_000);

    const token = actor.session.token;
    actor.client.terminate();

    const resumed = track(await TestClient.connect(testServer.url));
    resumed.send({ v: PROTOCOL_VERSION, type: "auth", token });
    const session = await resumed.next("session");
    expect(session.user.id).toBe(actor.userId);

    const round = await resumed.next("roundStart", 3_000);
    expect(round.roundId).toBe(start.roundId);
    expect(round.roundIndex).toBe(0);

    const score = await resumed.next("scoreUpdate", 3_000);
    expect(score.reason).toBe("resync");
    expect(playerIn(score, actor.userId).score).toBe(20);
  });
});

describe("match persistence", () => {
  it("writes one match record and persists Elo for registered accounts", async () => {
    const memory = new MemoryPersistence();
    const testServer = await setup({ persistence: memory, matchRoundTimeLimitMs: 50 });
    const { guests } = await joinCrew(testServer.url, 4, (url, index) =>
      connectAccount(url, `R${index + 1}`, `r${index + 1}@example.com`),
    );
    const host = guests[0];
    if (!host) throw new Error("missing host");
    await readyUp(guests);

    const final = await host.client.next("matchEnd", 10_000);
    await testServer.game.flushWrites();

    const deltaFor = new Map(final.ratingDeltas.map((entry) => [entry.playerId, entry.delta]));
    expect(guests.map((guest) => deltaFor.get(guest.userId))).toEqual([16, 5, -5, -16]);
    expect(final.ratingDeltas.reduce((sum, entry) => sum + entry.delta, 0)).toBe(0);

    const matches = memory.getMatches();
    expect(matches).toHaveLength(1);
    const record = matches[0];
    if (!record) throw new Error("match record missing");
    expect(record.roomCode).toMatch(/^[A-Z0-9]{6}$/);
    expect(record.rounds.map((round) => round.kind)).toEqual([...ROUND_KINDS]);
    expect(record.players).toHaveLength(4);
    for (const player of record.players) {
      expect(player.isGuest).toBe(false);
      expect(player.ratingBefore).toBe(1_200);
      expect(player.ratingAfter).toBe(1_200 + (deltaFor.get(player.userId) ?? 0));
      expect(player.delta).toBe(deltaFor.get(player.userId));
    }

    const users = await memory.getTopUsers(10);
    expect(users.map((user) => user.rating)).toEqual([1_216, 1_205, 1_195, 1_184]);
    expect(users.every((user) => user.gamesPlayed === 1)).toBe(true);
    expect(users.filter((user) => user.wins === 1)).toHaveLength(1);

    // The live session carries the new rating into the next match.
    const resumed = track(await TestClient.connect(testServer.url));
    resumed.send({ v: PROTOCOL_VERSION, type: "auth", token: host.session.token });
    const session = await resumed.next("session");
    expect(session.user.rating).toBe(1_216);
  });
});

describe("scoring and lives", () => {
  it("awards a correct move and costs a life on a wrong move", async () => {
    const { code, guests } = await startReadyMatch({ matchRoundTimeLimitMs: 1_000 });
    const [actor] = guests;
    if (!actor) throw new Error("missing actor");

    const start = await firstRound(guests);
    const order = solutionFor(code);

    const first = await submit(actor, start.roundId, { node: order[0] });
    expect(first.ok).toBe(true);
    expect(first.scoreDelta).toBe(20);

    const scored = await actor.client.next("scoreUpdate", 2_000);
    expect(scored.reason).toBe("move");
    expect(playerIn(scored, actor.userId)).toMatchObject({
      score: 20,
      roundScore: 20,
      streak: 1,
      delta: 20,
    });

    // The second consecutive correct move adds the first streak step (+2).
    const second = await submit(actor, start.roundId, { node: order[1] });
    expect(second.ok).toBe(true);
    expect(second.scoreDelta).toBe(22);
    const scoredAgain = await actor.client.next("scoreUpdate", 2_000);
    expect(playerIn(scoredAgain, actor.userId)).toMatchObject({
      score: 42,
      roundScore: 42,
      streak: 2,
      delta: 22,
    });

    // Re-visiting the start is rejected by every maze algorithm (BFS/DFS/Dijkstra).
    const wrong = await submit(actor, start.roundId, { node: order[0] });
    expect(wrong.ok).toBe(false);
    expect(wrong.lifeLost).toBe(true);
    expect(wrong.explanation).toBeTruthy();

    const penalized = await actor.client.next("scoreUpdate", 2_000);
    expect(penalized.reason).toBe("wrong_move");
    expect(playerIn(penalized, actor.userId)).toMatchObject({
      score: 42,
      roundScore: 42,
      streak: 0,
      delta: 0,
    });

    const snapshot = await actor.client.waitFor(
      (message) =>
        message.type === "roomState" &&
        message.room?.players.find((player) => player.id === actor.userId)?.lives === MAX_LIVES - 1,
      "life lost snapshot",
    );
    expect(snapshot.type).toBe("roomState");
  });

  it("eliminates a player at zero lives and rejects further moves", async () => {
    const { guests } = await startReadyMatch({ matchRoundTimeLimitMs: 2_000 });
    const [actor] = guests;
    if (!actor) throw new Error("missing actor");

    const start = await firstRound(guests);
    const puzzle = mazeFrom(start);
    const neighbors = new Set(
      (puzzle.adjacency[puzzle.start]?.neighbors ?? []).map((neighbor) => neighbor.node),
    );
    const wrongNode = puzzle.nodes.find(
      (node) => node.id !== puzzle.start && !neighbors.has(node.id),
    )?.id;
    if (wrongNode === undefined) throw new Error("maze has no non-neighbor node");

    for (let attempt = 0; attempt < MAX_LIVES; attempt += 1) {
      const wrong = await submit(actor, start.roundId, { node: wrongNode });
      expect(wrong.ok).toBe(false);
      expect(wrong.lifeLost).toBe(true);
    }

    const eliminated = await actor.client.waitFor(
      (message) =>
        message.type === "roomState" &&
        message.room?.players.find((player) => player.id === actor.userId)?.lives === 0,
      "eliminated snapshot",
    );
    expect(eliminated.type).toBe("roomState");

    const blocked = await submit(actor, start.roundId, { node: puzzle.start });
    expect(blocked.ok).toBe(false);
    expect(blocked.reason).toBe("Eliminated");
    expect(blocked.lifeLost).toBeUndefined();
  });

  it("awards the completion bonus after solving the round", async () => {
    const { code, guests } = await startReadyMatch({ matchRoundTimeLimitMs: 2_000 });
    const [actor] = guests;
    if (!actor) throw new Error("missing actor");

    const start = await firstRound(guests);
    const order = solutionFor(code);
    expect(order.length).toBeGreaterThan(1);

    let lastDelta = 0;
    for (const node of order) {
      const result = await submit(actor, start.roundId, { node });
      expect(result.ok, `node ${node}: ${result.reason ?? ""}`).toBe(true);
      lastDelta = result.scoreDelta ?? 0;
    }

    // Completion is worth at least the base completion bonus for difficulty 2.
    expect(lastDelta).toBeGreaterThanOrEqual(200);
    const snapshot = await actor.client.waitFor(
      (message) =>
        message.type === "roomState" &&
        (message.room?.players.find((player) => player.id === actor.userId)?.score ?? 0) > 200,
      "completed score snapshot",
    );
    expect(snapshot.type).toBe("roomState");
  });
});

describe("sabotage", () => {
  it("applies complexityTax, memoryLeak, cooldown, and self-target rules", async () => {
    const { code, guests } = await startReadyMatch({ matchRoundTimeLimitMs: 2_000 });
    const [attacker, victim, third, fourth] = guests;
    if (!attacker || !victim || !third || !fourth) throw new Error("missing guests");

    const start = await firstRound(guests);
    const order = solutionFor(code);

    const firstMove = await submit(victim, start.roundId, { node: order[0] });
    expect(firstMove.ok).toBe(true);
    await victim.client.next("scoreUpdate", 2_000);

    attacker.client.send({
      v: PROTOCOL_VERSION,
      type: "useSabotage",
      sabotageType: "complexityTax",
      targetId: victim.userId,
    });
    const tax = await victim.client.next("sabotageApplied", 2_000);
    expect(tax).toMatchObject({
      sabotageType: "complexityTax",
      byId: attacker.userId,
      targetId: victim.userId,
    });
    expect(tax.endsAt).toBeGreaterThan(Date.now() - 1_000);

    const taxedMove = await submit(victim, start.roundId, { node: order[1] });
    expect(taxedMove.ok).toBe(true);
    // Base 22 points at difficulty 2, halved by the tax.
    expect(taxedMove.scoreDelta).toBe(11);
    const taxedScore = await victim.client.next("scoreUpdate", 2_000);
    expect(playerIn(taxedScore, victim.userId)).toMatchObject({ score: 31, roundScore: 31 });

    third.client.send({
      v: PROTOCOL_VERSION,
      type: "useSabotage",
      sabotageType: "memoryLeak",
      targetId: victim.userId,
    });
    const leak = await victim.client.next("sabotageApplied", 2_000);
    expect(leak.sabotageType).toBe("memoryLeak");
    const leakedScore = await victim.client.next("scoreUpdate", 2_000);
    expect(leakedScore.reason).toBe("memory_leak");
    expect(playerIn(leakedScore, victim.userId)).toMatchObject({
      score: 0,
      roundScore: 0,
      delta: -31,
    });

    attacker.client.send({
      v: PROTOCOL_VERSION,
      type: "useSabotage",
      sabotageType: "fogOfWar",
      targetId: third.userId,
    });
    expect((await attacker.client.next("error", 2_000)).code).toBe("sabotage_unavailable");

    fourth.client.send({
      v: PROTOCOL_VERSION,
      type: "useSabotage",
      sabotageType: "fogOfWar",
      targetId: fourth.userId,
    });
    expect((await fourth.client.next("error", 2_000)).code).toBe("sabotage_blocked");
  });

  it("rejects sabotage and moves outside an active round", async () => {
    const { url } = await setup();
    const { guests } = await joinCrew(url, 2);
    const [host, other] = guests;
    if (!host || !other) throw new Error("missing guests");

    host.client.send({
      v: PROTOCOL_VERSION,
      type: "useSabotage",
      sabotageType: "fogOfWar",
      targetId: other.userId,
    });
    expect((await host.client.next("error")).code).toBe("sabotage_unavailable");

    host.client.send({
      v: PROTOCOL_VERSION,
      type: "submitMove",
      roundId: "not-a-round",
      move: { node: 0 },
    });
    expect((await host.client.next("error")).code).toBe("round_not_active");
  });
});
