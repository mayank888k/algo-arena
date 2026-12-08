import { LEADERBOARD_REFRESH_MS, LEADERBOARD_SIZE } from "@algo-arena/shared";
import type { LeaderboardEntry } from "@algo-arena/shared";

import type { Logger } from "./log.js";
import type { Persistence, UserRecord } from "./persistence.js";

export interface LeaderboardSnapshot {
  entries: LeaderboardEntry[];
  /** Epoch ms of the last successful refresh; 0 when no load has succeeded. */
  refreshedAt: number;
  nextRefreshAt: number;
}

export interface LeaderboardServiceOptions {
  persistence: Persistence;
  logger: Logger;
  refreshMs?: number;
  size?: number;
  now?: () => number;
  /** Hard cap on cached personal ranks outside the top page (oldest evicted first). */
  outsideRankLimit?: number;
}

function toEntry(user: UserRecord, rank: number): LeaderboardEntry {
  return {
    playerId: user.userId,
    name: user.name,
    rank,
    rating: user.rating,
    gamesPlayed: user.gamesPlayed,
    wins: user.wins,
  };
}

/**
 * In-process leaderboard cache. The top 100 is loaded at most once per refresh
 * window (45s by default); leaderboard requests never scan the database. The
 * caller's rank is served from the cached page when possible, otherwise from an
 * indexed lookup cached for the same window.
 */
export class LeaderboardService {
  private readonly persistence: Persistence;
  private readonly logger: Logger;
  private readonly refreshMs: number;
  private readonly size: number;
  private readonly now: () => number;
  private readonly outsideRankLimit: number;

  private snapshot: LeaderboardSnapshot | null = null;
  private refreshing: Promise<LeaderboardSnapshot> | null = null;
  private timer: NodeJS.Timeout | null = null;
  /** Set after a match so the next request reloads instead of waiting for the window. */
  private dirty = false;
  /** Back-off after a failed load so an outage cannot hot-loop the database. */
  private retryAt = 0;
  /** Ranks for players outside the top page, valid for one refresh window. */
  private readonly outsideRanks = new Map<string, LeaderboardEntry>();

  constructor(options: LeaderboardServiceOptions) {
    this.persistence = options.persistence;
    this.logger = options.logger;
    this.refreshMs = Math.max(1, options.refreshMs ?? LEADERBOARD_REFRESH_MS);
    this.size = Math.max(1, options.size ?? LEADERBOARD_SIZE);
    this.now = options.now ?? Date.now;
    this.outsideRankLimit = Math.max(1, options.outsideRankLimit ?? 500);
  }

  /** Starts the background refresh. Loading is lazy so the first request sees fresh data. */
  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.refresh();
    }, this.refreshMs);
    this.timer.unref();
  }

  stop(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
  }

  /** Cache diagnostics for /health; never includes player data. */
  stats(): { entries: number; refreshedAt: number; outsideRanks: number } {
    return {
      entries: this.snapshot?.entries.length ?? 0,
      refreshedAt: this.snapshot?.refreshedAt ?? 0,
      outsideRanks: this.outsideRanks.size,
    };
  }

  /** Force the next read to reload (ratings changed at match end). */
  markDirty(): void {
    this.dirty = true;
  }

  private isFresh(snapshot: LeaderboardSnapshot, now: number): boolean {
    return snapshot.refreshedAt > 0 && snapshot.refreshedAt + this.refreshMs > now;
  }

  async get(): Promise<LeaderboardSnapshot> {
    const now = this.now();
    if (!this.dirty && this.snapshot && this.isFresh(this.snapshot, now)) return this.snapshot;
    if (now < this.retryAt) {
      return (
        this.snapshot ?? {
          entries: [],
          refreshedAt: 0,
          nextRefreshAt: this.retryAt,
        }
      );
    }
    return this.refresh(now);
  }

  /** Coalesces concurrent callers into one database read. */
  async refresh(now: number = this.now()): Promise<LeaderboardSnapshot> {
    if (this.refreshing) return this.refreshing;
    const task = this.load(now).finally(() => {
      if (this.refreshing === task) this.refreshing = null;
    });
    this.refreshing = task;
    return task;
  }

  /** The caller's rank, reusing the current page or a per-window cached lookup. */
  async standingFor(
    userId: string,
    snapshot?: LeaderboardSnapshot,
  ): Promise<LeaderboardEntry | null> {
    const page = snapshot ?? (await this.get());
    if (page.refreshedAt === 0) return null;
    const cached = page.entries.find((entry) => entry.playerId === userId);
    if (cached) return cached;

    const now = this.now();
    const outside = this.outsideRanks.get(userId);
    if (!this.dirty && outside && this.isFresh(page, now)) return outside;

    try {
      const standing = await this.persistence.getUserStanding(userId);
      if (!standing) return null;
      const entry = toEntry(standing.user, standing.rank);
      this.cacheOutsideRank(userId, entry);
      return entry;
    } catch (error) {
      // A failed personal-rank lookup should not hide the cached board.
      this.logger.warn("leaderboard_rank_failed", {
        error: error instanceof Error ? error.message : "unknown",
      });
      return null;
    }
  }

  private cacheOutsideRank(userId: string, entry: LeaderboardEntry): void {
    this.outsideRanks.set(userId, entry);
    // Map preserves insertion order, so the first key is the oldest entry.
    while (this.outsideRanks.size > this.outsideRankLimit) {
      const oldest = this.outsideRanks.keys().next().value;
      if (oldest === undefined) break;
      this.outsideRanks.delete(oldest);
    }
  }

  private async load(now: number): Promise<LeaderboardSnapshot> {
    try {
      const users = await this.persistence.getTopUsers(this.size);
      const snapshot: LeaderboardSnapshot = {
        entries: users.map((user, index) => toEntry(user, index + 1)),
        refreshedAt: now,
        nextRefreshAt: now + this.refreshMs,
      };
      this.snapshot = snapshot;
      this.dirty = false;
      this.retryAt = 0;
      this.outsideRanks.clear();
      return snapshot;
    } catch (error) {
      this.retryAt = now + Math.min(this.refreshMs, 5_000);
      this.logger.error("leaderboard_refresh_failed", {
        error: error instanceof Error ? error.message : "unknown",
      });
      if (this.snapshot) {
        // Keep serving the last good page; the next window retries the database.
        return { ...this.snapshot, nextRefreshAt: now + this.refreshMs };
      }
      return { entries: [], refreshedAt: 0, nextRefreshAt: now + this.refreshMs };
    }
  }
}
