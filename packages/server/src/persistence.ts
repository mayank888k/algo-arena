import { MongoClient, MongoServerError } from "mongodb";
import type { Collection } from "mongodb";

import type { QuizDifficulty, QuizTopic } from "@algo-arena/shared";

export interface UserRecord {
  userId: string;
  email: string | null;
  name: string;
  passwordHash: string | null;
  isGuest: boolean;
  rating: number;
  gamesPlayed: number;
  wins: number;
  createdAt: number;
  updatedAt: number;
}

export interface NewUserInput {
  userId: string;
  email: string;
  name: string;
  passwordHash: string;
  rating: number;
}

export interface MatchPlayerRecord {
  userId: string;
  name: string;
  isGuest: boolean;
  score: number;
  correctCount: number;
  placement: number;
  ratingBefore: number;
  ratingAfter: number;
  delta: number;
}

export interface MatchQuestionRecord {
  index: number;
  questionId: string;
  topic: QuizTopic;
  difficulty: QuizDifficulty;
  startsAt: number;
  endsAt: number;
}

export interface MatchRecord {
  matchId: string;
  roomCode: string;
  startedAt: number;
  endedAt: number;
  questions: MatchQuestionRecord[];
  players: MatchPlayerRecord[];
}

export interface RatingUpdate {
  userId: string;
  rating: number;
  win: boolean;
  updatedAt: number;
}

/** Thrown when two registrations race for the same email. */
export class DuplicateEmailError extends Error {
  constructor() {
    super("That email is already registered.");
    this.name = "DuplicateEmailError";
  }
}

export interface UserStanding {
  /** 1-based rank among registered players; ties share a rank. */
  rank: number;
  user: UserRecord;
}

export interface Persistence {
  readonly driver: "memory" | "mongo";
  init(): Promise<void>;
  close(): Promise<void>;
  findUserByEmail(email: string): Promise<UserRecord | null>;
  findUserById(userId: string): Promise<UserRecord | null>;
  createUser(input: NewUserInput): Promise<UserRecord>;
  /** Exactly one match insert plus one ratings bulkWrite. */
  recordMatch(match: MatchRecord, ratingUpdates: RatingUpdate[]): Promise<void>;
  getTopUsers(limit: number): Promise<UserRecord[]>;
  /** Rank for a registered user, using the same ordering as getTopUsers. */
  getUserStanding(userId: string): Promise<UserStanding | null>;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/* -------------------------------------------------------------------------- */
/* In-memory fallback (local dev and tests; no Atlas required)                 */
/* -------------------------------------------------------------------------- */

export class MemoryPersistence implements Persistence {
  readonly driver = "memory" as const;
  private readonly usersById = new Map<string, UserRecord>();
  private readonly usersByEmail = new Map<string, string>();
  private readonly matchRecords: MatchRecord[] = [];

  async init(): Promise<void> {}

  async close(): Promise<void> {}

  async findUserByEmail(email: string): Promise<UserRecord | null> {
    const userId = this.usersByEmail.get(normalizeEmail(email));
    if (!userId) return null;
    return this.usersById.get(userId) ?? null;
  }

  async findUserById(userId: string): Promise<UserRecord | null> {
    return this.usersById.get(userId) ?? null;
  }

  async createUser(input: NewUserInput): Promise<UserRecord> {
    const email = normalizeEmail(input.email);
    if (this.usersByEmail.has(email)) throw new DuplicateEmailError();
    const now = Date.now();
    const user: UserRecord = {
      userId: input.userId,
      email,
      name: input.name,
      passwordHash: input.passwordHash,
      isGuest: false,
      rating: input.rating,
      gamesPlayed: 0,
      wins: 0,
      createdAt: now,
      updatedAt: now,
    };
    this.usersById.set(user.userId, user);
    this.usersByEmail.set(email, user.userId);
    return user;
  }

  async recordMatch(match: MatchRecord, ratingUpdates: RatingUpdate[]): Promise<void> {
    this.matchRecords.push(match);
    for (const update of ratingUpdates) {
      const user = this.usersById.get(update.userId);
      if (!user) continue;
      user.rating = update.rating;
      user.gamesPlayed += 1;
      if (update.win) user.wins += 1;
      user.updatedAt = update.updatedAt;
    }
  }

  async getTopUsers(limit: number): Promise<UserRecord[]> {
    return [...this.usersById.values()]
      .sort((a, b) => b.rating - a.rating || a.updatedAt - b.updatedAt)
      .slice(0, Math.max(0, limit));
  }

  async getUserStanding(userId: string): Promise<UserStanding | null> {
    const user = this.usersById.get(userId);
    if (!user || user.isGuest) return null;
    const better = [...this.usersById.values()].filter(
      (other) =>
        other.userId !== user.userId &&
        (other.rating > user.rating ||
          (other.rating === user.rating && other.updatedAt < user.updatedAt)),
    ).length;
    return { rank: better + 1, user };
  }

  getMatches(): readonly MatchRecord[] {
    return this.matchRecords;
  }
}

/* -------------------------------------------------------------------------- */
/* MongoDB Atlas (official driver)                                            */
/* -------------------------------------------------------------------------- */

interface UserDoc extends Omit<UserRecord, "userId"> {
  _id: string;
}

interface MatchDoc extends Omit<MatchRecord, "matchId"> {
  _id: string;
}

function docToUser(doc: UserDoc): UserRecord {
  return {
    userId: doc._id,
    email: doc.email,
    name: doc.name,
    passwordHash: doc.passwordHash,
    isGuest: doc.isGuest,
    rating: doc.rating,
    gamesPlayed: doc.gamesPlayed,
    wins: doc.wins,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export class MongoPersistence implements Persistence {
  readonly driver = "mongo" as const;
  private readonly client: MongoClient;
  private users: Collection<UserDoc> | null = null;
  private matches: Collection<MatchDoc> | null = null;

  constructor(
    uri: string,
    private readonly dbName: string,
  ) {
    this.client = new MongoClient(uri, { serverSelectionTimeoutMS: 5_000 });
  }

  async init(): Promise<void> {
    await this.client.connect();
    const db = this.client.db(this.dbName);
    this.users = db.collection<UserDoc>("users");
    this.matches = db.collection<MatchDoc>("matches");
    await this.users.createIndex(
      { email: 1 },
      { unique: true, partialFilterExpression: { email: { $type: "string" } } },
    );
    await this.users.createIndex({ rating: -1, updatedAt: 1 });
    await this.matches.createIndex({ endedAt: -1 });
  }

  async close(): Promise<void> {
    await this.client.close();
    this.users = null;
    this.matches = null;
  }

  private userCollection(): Collection<UserDoc> {
    if (!this.users) throw new Error("MongoPersistence is not initialized");
    return this.users;
  }

  private matchCollection(): Collection<MatchDoc> {
    if (!this.matches) throw new Error("MongoPersistence is not initialized");
    return this.matches;
  }

  async findUserByEmail(email: string): Promise<UserRecord | null> {
    const doc = await this.userCollection().findOne({ email: normalizeEmail(email) });
    return doc ? docToUser(doc) : null;
  }

  async findUserById(userId: string): Promise<UserRecord | null> {
    const doc = await this.userCollection().findOne({ _id: userId });
    return doc ? docToUser(doc) : null;
  }

  async createUser(input: NewUserInput): Promise<UserRecord> {
    const now = Date.now();
    const doc: UserDoc = {
      _id: input.userId,
      email: normalizeEmail(input.email),
      name: input.name,
      passwordHash: input.passwordHash,
      isGuest: false,
      rating: input.rating,
      gamesPlayed: 0,
      wins: 0,
      createdAt: now,
      updatedAt: now,
    };
    try {
      await this.userCollection().insertOne(doc);
    } catch (error) {
      if (error instanceof MongoServerError && error.code === 11_000) {
        throw new DuplicateEmailError();
      }
      throw error;
    }
    return docToUser(doc);
  }

  async recordMatch(match: MatchRecord, ratingUpdates: RatingUpdate[]): Promise<void> {
    const doc: MatchDoc = {
      _id: match.matchId,
      roomCode: match.roomCode,
      startedAt: match.startedAt,
      endedAt: match.endedAt,
      questions: match.questions,
      players: match.players,
    };
    await this.matchCollection().insertOne(doc);
    if (ratingUpdates.length === 0) return;
    await this.userCollection().bulkWrite(
      ratingUpdates.map((update) => ({
        updateOne: {
          filter: { _id: update.userId },
          update: {
            $set: { rating: update.rating, updatedAt: update.updatedAt },
            $inc: { gamesPlayed: 1, wins: update.win ? 1 : 0 },
          },
        },
      })),
    );
  }

  async getTopUsers(limit: number): Promise<UserRecord[]> {
    const docs = await this.userCollection()
      .find({ isGuest: false })
      .sort({ rating: -1, updatedAt: 1 })
      .limit(Math.max(0, limit))
      .toArray();
    return docs.map(docToUser);
  }

  async getUserStanding(userId: string): Promise<UserStanding | null> {
    const doc = await this.userCollection().findOne({ _id: userId });
    if (!doc || doc.isGuest) return null;
    const better = await this.userCollection().countDocuments({
      isGuest: false,
      $or: [
        { rating: { $gt: doc.rating } },
        { rating: doc.rating, updatedAt: { $lt: doc.updatedAt } },
      ],
    });
    return { rank: better + 1, user: docToUser(doc) };
  }
}

export interface PersistenceConfig {
  mongodbUri: string;
  mongodbDbName: string;
}

export function createPersistence(config: PersistenceConfig): Persistence {
  const uri = config.mongodbUri.trim();
  return uri ? new MongoPersistence(uri, config.mongodbDbName) : new MemoryPersistence();
}
