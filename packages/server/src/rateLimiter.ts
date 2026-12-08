export interface TokenBucketOptions {
  capacity: number;
  /** Tokens refilled per millisecond (0 disables refill). */
  refillPerMs: number;
  now?: () => number;
  initialTokens?: number;
}

/** Classic token bucket. All state is per key; nothing is persisted. */
export class TokenBucket {
  private readonly capacity: number;
  private readonly refillPerMs: number;
  private readonly now: () => number;
  private tokens: number;
  private lastRefill: number;

  constructor(options: TokenBucketOptions) {
    if (!Number.isFinite(options.capacity) || options.capacity <= 0) {
      throw new Error("TokenBucket capacity must be a positive number");
    }
    if (!Number.isFinite(options.refillPerMs) || options.refillPerMs < 0) {
      throw new Error("TokenBucket refillPerMs must be a non-negative number");
    }
    this.capacity = options.capacity;
    this.refillPerMs = options.refillPerMs;
    this.now = options.now ?? Date.now;
    this.tokens = Math.min(options.initialTokens ?? options.capacity, options.capacity);
    this.lastRefill = this.now();
  }

  private refill(now: number): void {
    const elapsed = now - this.lastRefill;
    if (elapsed <= 0) return;
    if (this.refillPerMs > 0) {
      this.tokens = Math.min(this.capacity, this.tokens + elapsed * this.refillPerMs);
    }
    this.lastRefill = now;
  }

  tryTake(cost = 1): boolean {
    this.refill(this.now());
    if (this.tokens + Number.EPSILON >= cost) {
      this.tokens -= cost;
      return true;
    }
    return false;
  }

  available(): number {
    this.refill(this.now());
    return this.tokens;
  }
}

export interface KeyedRateLimiterOptions {
  capacity: number;
  refillPerMs: number;
  now?: () => number;
  /** Idle keys older than this are swept. */
  ttlMs?: number;
  /** Hard bound on map size to protect the process. */
  maxKeys?: number;
}

interface Entry {
  bucket: TokenBucket;
  lastSeen: number;
}

/** One bucket per string key (IP, session, room code) with bounded memory. */
export class KeyedRateLimiter {
  private readonly buckets = new Map<string, Entry>();
  private readonly capacity: number;
  private readonly refillPerMs: number;
  private readonly now: () => number;
  private readonly ttlMs: number;
  private readonly maxKeys: number;

  constructor(options: KeyedRateLimiterOptions) {
    this.capacity = options.capacity;
    this.refillPerMs = options.refillPerMs;
    this.now = options.now ?? Date.now;
    this.ttlMs = options.ttlMs ?? 10 * 60_000;
    this.maxKeys = options.maxKeys ?? 10_000;
  }

  tryTake(key: string): boolean {
    const now = this.now();
    let entry = this.buckets.get(key);
    if (!entry) {
      entry = {
        bucket: new TokenBucket({
          capacity: this.capacity,
          refillPerMs: this.refillPerMs,
          now: this.now,
        }),
        lastSeen: now,
      };
      this.buckets.set(key, entry);
    }
    entry.lastSeen = now;
    const allowed = entry.bucket.tryTake();
    this.enforceBounds(now);
    return allowed;
  }

  sweep(now: number = this.now()): number {
    let removed = 0;
    for (const [key, entry] of this.buckets) {
      if (now - entry.lastSeen > this.ttlMs) {
        this.buckets.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  private enforceBounds(now: number): void {
    if (this.buckets.size <= this.maxKeys) return;
    this.sweep(now);
    if (this.buckets.size <= this.maxKeys) return;
    for (const key of this.buckets.keys()) {
      if (this.buckets.size <= this.maxKeys) break;
      this.buckets.delete(key);
    }
  }

  get size(): number {
    return this.buckets.size;
  }
}
