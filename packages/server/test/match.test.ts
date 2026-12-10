import { afterEach, describe, expect, it } from "vitest";

import { PROTOCOL_VERSION, QUESTION_COUNT } from "@algo-arena/shared";
import type { MatchDifficulty, MatchEndMessage, QuestionEndMessage } from "@algo-arena/shared";

import { MemoryPersistence } from "../src/persistence.js";
import { buildDeck } from "../src/quiz/deck.js";
import { createRng } from "../src/quiz/rng.js";
import type { QuizQuestion } from "../src/quiz/types.js";
import { TestClient, connectGuest } from "./helpers/testClient.js";
import type { GuestClient } from "./helpers/testClient.js";
import { startTestServer } from "./helpers/testServer.js";
import type { TestServer } from "./helpers/testServer.js";

const clients: TestClient[] = [];
let server: TestServer | null = null;

const TEST_SEED = "quiz-match-test-seed";
const testDeck = (): QuizQuestion[] =>
  buildDeck({ difficulty: "mixed", random: createRng(TEST_SEED) });

async function setup(overrides: Parameters<typeof startTestServer>[0] = {}): Promise<TestServer> {
  server = await startTestServer({
    matchCountdownMs: 10,
    matchRevealMs: 10,
    matchQuestionTimeLimitMs: 1_000,
    matchDeckFactory: testDeck,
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

async function joinCrew(url: string, count = 4, difficulty?: MatchDifficulty): Promise<Crew> {
  const guests: GuestClient[] = [];
  for (let index = 0; index < count; index += 1) {
    const guest = await connectGuest(url, `P${index + 1}`);
    track(guest.client);
    guests.push(guest);
  }

  const host = guests[0];
  if (!host) throw new Error("joinCrew requires at least one player");
  host.client.send(
    difficulty
      ? { v: PROTOCOL_VERSION, type: "createRoom", difficulty }
      : { v: PROTOCOL_VERSION, type: "createRoom" },
  );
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

/** The host starts the match; the room snapshot is drained, countdown stays queued. */
async function startMatch(guests: GuestClient[]): Promise<void> {
  const host = guests[0];
  if (!host) throw new Error("missing host");
  host.client.send({ v: PROTOCOL_VERSION, type: "startMatch" });
  await Promise.all(guests.map((member) => member.client.next("roomState")));
}

async function startReadyMatch(
  overrides: Parameters<typeof startTestServer>[0] = {},
): Promise<{ testServer: TestServer; code: string; guests: GuestClient[] }> {
  const testServer = await setup(overrides);
  const { code, guests } = await joinCrew(testServer.url, 4);
  await readyUp(guests);
  await startMatch(guests);
  return { testServer, code, guests };
}

function sendAnswer(guest: GuestClient, question: QuizQuestion, correct: boolean): number {
  const choiceIndex = correct ? question.answer : (question.answer + 1) % 4;
  guest.client.send({
    v: PROTOCOL_VERSION,
    type: "answer",
    questionId: question.id,
    choiceIndex,
  });
  return choiceIndex;
}

function basePoints(question: QuizQuestion): number {
  if (question.difficulty === "easy") return 100;
  if (question.difficulty === "medium") return 150;
  return 200;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("match lifecycle", () => {
  it("starts when the host asks with two players and locks late joiners out", async () => {
    const testServer = await setup();
    const { code, guests } = await joinCrew(testServer.url, 2);
    await readyUp(guests);
    await startMatch(guests);

    for (const guest of guests) {
      const countdown = await guest.client.next("countdown");
      expect(countdown.durationMs).toBeGreaterThan(0);
    }

    const late = await connectGuest(testServer.url, "Late");
    track(late.client);
    late.client.send({ v: PROTOCOL_VERSION, type: "joinRoom", code });
    expect((await late.client.next("error")).code).toBe("room_in_progress");
  });

  it("plays twenty questions and ends with standings and rating deltas", async () => {
    const { guests } = await startReadyMatch();
    const host = guests[0];
    if (!host) throw new Error("missing host");
    const deck = testDeck();

    for (let index = 0; index < QUESTION_COUNT; index += 1) {
      const start = await host.client.next("questionStart", 3_000);
      expect(start.questionIndex).toBe(index);
      expect(start.questionCount).toBe(QUESTION_COUNT);
      expect(start.options).toHaveLength(4);

      const question = deck[index];
      if (!question) throw new Error(`missing deck question ${index}`);
      guests.forEach((guest, guestIndex) => {
        sendAnswer(guest, question, guestIndex === 0);
      });

      const end = await host.client.next("questionEnd", 3_000);
      expect(end.questionIndex).toBe(index);
      expect(end.questionId).toBe(question.id);
      expect(end.correctIndex).toBe(question.answer);
      expect(end.results).toHaveLength(4);
      expect(end.nextQuestionStartsAt === null).toBe(index === QUESTION_COUNT - 1);
    }

    const ended = await host.client.next("matchEnd", 3_000);
    expect(ended.standings).toHaveLength(4);
    expect(ended.ratingDeltas).toHaveLength(4);
    expect(ended.standings[0]).toMatchObject({
      playerId: host.userId,
      correctCount: QUESTION_COUNT,
    });
    expect(ended.standings[0]?.placement).toBe(1);

    const total = ended.ratingDeltas.reduce((sum, entry) => sum + entry.delta, 0);
    expect(Math.abs(total)).toBeLessThanOrEqual(4);

    const roomState = await host.client.waitFor(
      (message) => message.type === "roomState" && message.room?.phase === "matchEnd",
      "match end snapshot",
    );
    expect(roomState.type).toBe("roomState");

    for (const guest of guests) {
      expect(guest.client.protocolErrors).toEqual([]);
    }
  });

  it("reveals nothing until every player answers or the timer expires", async () => {
    const { guests } = await startReadyMatch({ matchQuestionTimeLimitMs: 800 });
    const host = guests[0];
    if (!host) throw new Error("missing host");
    const question = testDeck()[0];
    if (!question) throw new Error("missing question");

    const start = await host.client.next("questionStart", 3_000);
    expect(start.questionId).toBe(question.id);

    sendAnswer(host, question, true);
    expect((await host.client.next("answerAck", 1_000)).questionId).toBe(question.id);

    await sleep(80);
    expect(host.client.messagesOfType("questionEnd")).toHaveLength(0);

    for (const guest of guests.slice(1)) sendAnswer(guest, question, false);
    const end = await host.client.next("questionEnd", 2_000);
    expect(end.results).toHaveLength(4);
  });

  it("keeps live scores frozen until the question ends", async () => {
    const { guests } = await startReadyMatch({ matchQuestionTimeLimitMs: 2_000 });
    const host = guests[0];
    const other = guests[1];
    if (!host || !other) throw new Error("missing guests");
    const question = testDeck()[0];
    if (!question) throw new Error("missing question");

    await host.client.next("questionStart", 3_000);
    sendAnswer(host, question, true);
    await host.client.next("answerAck", 1_000);

    // The answer broadcast must not leak the score before the timer/reveal.
    const during = await host.client.waitFor(
      (message) =>
        message.type === "roomState" &&
        message.room?.players.find((player) => player.id === host.userId)?.answered === true,
      "answered snapshot",
    );
    if (during.type !== "roomState" || !during.room) throw new Error("missing room state");
    expect(during.room.players.find((player) => player.id === host.userId)?.score).toBe(0);

    // Once everyone has answered the question ends and totals are applied.
    sendAnswer(other, question, false);
    const end = await host.client.next("questionEnd", 2_000);
    expect(end.results.find((result) => result.playerId === host.userId)?.score).toBeGreaterThan(0);

    const after = await host.client.waitFor(
      (message) =>
        message.type === "roomState" &&
        (message.room?.players.find((player) => player.id === host.userId)?.score ?? 0) > 0,
      "settled snapshot",
    );
    if (after.type !== "roomState" || !after.room) throw new Error("missing room state");
    expect(after.room.players.find((player) => player.id === host.userId)?.score).toBeGreaterThan(
      0,
    );
  });

  it("rejects duplicate answers and answers for the wrong question", async () => {
    const { guests } = await startReadyMatch({ matchQuestionTimeLimitMs: 2_000 });
    const host = guests[0];
    if (!host) throw new Error("missing host");
    const question = testDeck()[0];
    if (!question) throw new Error("missing question");

    await host.client.next("questionStart", 3_000);

    host.client.send({
      v: PROTOCOL_VERSION,
      type: "answer",
      questionId: question.id,
      choiceIndex: question.answer,
    });
    await host.client.next("answerAck", 1_000);

    host.client.send({
      v: PROTOCOL_VERSION,
      type: "answer",
      questionId: question.id,
      choiceIndex: question.answer,
    });
    expect((await host.client.next("error", 1_000)).code).toBe("already_answered");

    host.client.send({
      v: PROTOCOL_VERSION,
      type: "answer",
      questionId: "not-the-question",
      choiceIndex: 0,
    });
    expect((await host.client.next("error", 1_000)).code).toBe("question_not_active");

    for (const guest of guests.slice(1)) sendAnswer(guest, question, false);
    await host.client.next("questionEnd", 2_000);
  });

  it("awards base points, speed bonus, and streak bonus on correct answers", async () => {
    const { guests } = await startReadyMatch({ matchQuestionTimeLimitMs: 1_000 });
    const host = guests[0];
    if (!host) throw new Error("missing host");
    const deck = testDeck();

    const first = deck[0];
    const second = deck[1];
    if (!first || !second) throw new Error("missing questions");

    await host.client.next("questionStart", 3_000);
    sendAnswer(host, first, true);
    for (const guest of guests.slice(1)) sendAnswer(guest, first, false);
    const endOne = await host.client.next("questionEnd", 2_000);
    const mineOne = endOne.results.find((entry) => entry.playerId === host.userId);
    const baseOne = basePoints(first);
    expect(mineOne?.correct).toBe(true);
    expect(mineOne?.streak).toBe(1);
    expect(mineOne?.scoreDelta).toBeGreaterThanOrEqual(baseOne);
    expect(mineOne?.scoreDelta).toBeLessThanOrEqual(baseOne + 60);

    await host.client.next("questionStart", 3_000);
    sendAnswer(host, second, true);
    for (const guest of guests.slice(1)) sendAnswer(guest, second, false);
    const endTwo = await host.client.next("questionEnd", 2_000);
    const mineTwo = endTwo.results.find((entry) => entry.playerId === host.userId);
    const baseTwo = basePoints(second);
    expect(mineTwo?.streak).toBe(2);
    expect(mineTwo?.scoreDelta).toBeGreaterThanOrEqual(baseTwo + 20);
    expect(mineTwo?.scoreDelta).toBeLessThanOrEqual(baseTwo + 80);

    const wrong = endTwo.results.find((entry) => entry.playerId === guests[1]?.userId);
    expect(wrong).toMatchObject({ correct: false, scoreDelta: 0, streak: 0 });
  });

  it("keeps every player in the match — no elimination", async () => {
    const { guests } = await startReadyMatch({ matchQuestionTimeLimitMs: 120 });
    const host = guests[0];
    const loner = guests[3];
    if (!host || !loner) throw new Error("missing players");
    const deck = testDeck();

    // Player 4 never answers; the timer ends each question for them.
    for (let index = 0; index < QUESTION_COUNT; index += 1) {
      await host.client.next("questionStart", 3_000);
      const question = deck[index];
      if (!question) throw new Error("missing question");
      guests.slice(0, 3).forEach((guest) => sendAnswer(guest, question, true));
      await host.client.next("questionEnd", 2_000);
    }

    const ended: MatchEndMessage = await host.client.next("matchEnd", 3_000);
    expect(ended.standings).toHaveLength(4);
    const lonerRow = ended.standings.find((entry) => entry.playerId === loner.userId);
    expect(lonerRow).toBeDefined();
    expect(lonerRow?.correctCount).toBe(0);
    expect(lonerRow?.placement).toBe(4);

    // The seat is still present and connected after the match.
    expect(host.client.lastRoomState()?.players).toHaveLength(4);
  });
});

describe("domain validation and persistence", () => {
  it("persists one match with twenty question records", async () => {
    const memory = new MemoryPersistence();
    await setup({ persistence: memory });
    const { code, guests } = await joinCrew(server?.url ?? "");
    await readyUp(guests);
    await startMatch(guests);
    const host = guests[0];
    if (!host) throw new Error("missing host");
    const deck = testDeck();

    for (let index = 0; index < QUESTION_COUNT; index += 1) {
      await host.client.next("questionStart", 3_000);
      const question = deck[index];
      if (!question) throw new Error("missing question");
      guests.forEach((guest) => sendAnswer(guest, question, true));
      await host.client.next("questionEnd", 2_000);
    }
    await host.client.next("matchEnd", 3_000);
    await server?.game.flushWrites();

    const records = memory.getMatches();
    expect(records).toHaveLength(1);
    const record = records[0];
    if (!record) throw new Error("match not recorded");
    expect(record.roomCode).toBe(code);
    expect(record.questions).toHaveLength(QUESTION_COUNT);
    expect(record.questions[0]).toMatchObject({
      index: 0,
      questionId: deck[0]?.id,
      topic: deck[0]?.topic,
      difficulty: deck[0]?.difficulty,
    });
    expect(record.players).toHaveLength(4);
    expect(record.players.every((player) => player.correctCount === QUESTION_COUNT)).toBe(true);
    expect("rounds" in record).toBe(false);
  });

  it("resumes a reconnecting player mid-question", async () => {
    const { guests } = await startReadyMatch({ reconnectGraceMs: 2_000 });
    const host = guests[0];
    const dropper = guests[1];
    if (!host || !dropper) throw new Error("missing players");

    const start = await host.client.next("questionStart", 3_000);
    const question = testDeck()[0];
    if (!question) throw new Error("missing question");

    await dropper.client.close();

    const resumed = track(await TestClient.connect(server?.url ?? ""));
    resumed.send({ v: PROTOCOL_VERSION, type: "auth", token: dropper.session.token });
    await resumed.next("session", 3_000);
    const resumedStart = await resumed.waitForNext(
      (message) => message.type === "questionStart",
      "questionStart on resume",
      2_000,
    );
    expect(resumedStart.type).toBe("questionStart");
    if (resumedStart.type === "questionStart") {
      expect(resumedStart.questionId).toBe(start.questionId);
    }

    resumed.send({
      v: PROTOCOL_VERSION,
      type: "answer",
      questionId: question.id,
      choiceIndex: question.answer,
    });
    expect((await resumed.next("answerAck", 2_000)).questionId).toBe(question.id);

    for (const guest of [host, ...guests.slice(2)]) sendAnswer(guest, question, false);
    const end: QuestionEndMessage = await host.client.next("questionEnd", 2_000);
    expect(end.questionId).toBe(question.id);
  });

  it("uses the host-selected difficulty when building the default deck", async () => {
    let seen: string | null = null;
    const testServer = await setup({
      matchDeckFactory: (room) => {
        seen = room.difficulty;
        return testDeck();
      },
    });
    const { guests } = await joinCrew(testServer.url, 4, "hard");
    await readyUp(guests);
    await startMatch(guests);

    const host = guests[0];
    if (!host) throw new Error("missing host");
    await host.client.next("questionStart", 3_000);
    expect(seen).toBe("hard");
  });
});
