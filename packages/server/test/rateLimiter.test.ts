import { describe, expect, it } from "vitest";

import { KeyedRateLimiter, TokenBucket } from "../src/rateLimiter.js";

describe("TokenBucket", () => {
  it("allows a burst then refills over time", () => {
    let now = 0;
    const bucket = new TokenBucket({
      capacity: 2,
      refillPerMs: 1 / 1_000,
      now: () => now,
    });

    expect(bucket.tryTake()).toBe(true);
    expect(bucket.tryTake()).toBe(true);
    expect(bucket.tryTake()).toBe(false);

    now += 1_000;
    expect(bucket.tryTake()).toBe(true);
    expect(bucket.tryTake()).toBe(false);
  });

  it("never exceeds capacity after a long idle period", () => {
    let now = 0;
    const bucket = new TokenBucket({ capacity: 3, refillPerMs: 1 / 1_000, now: () => now });
    now += 60_000;
    expect(bucket.available()).toBe(3);
    expect(bucket.tryTake(4)).toBe(false);
  });
});

describe("KeyedRateLimiter", () => {
  it("isolates buckets per key", () => {
    const limiter = new KeyedRateLimiter({ capacity: 1, refillPerMs: 0 });
    expect(limiter.tryTake("a")).toBe(true);
    expect(limiter.tryTake("a")).toBe(false);
    expect(limiter.tryTake("b")).toBe(true);
  });

  it("sweeps idle keys and bounds map growth", () => {
    let now = 0;
    const limiter = new KeyedRateLimiter({
      capacity: 1,
      refillPerMs: 0,
      now: () => now,
      ttlMs: 1_000,
      maxKeys: 3,
    });

    limiter.tryTake("a");
    limiter.tryTake("b");
    limiter.tryTake("c");
    limiter.tryTake("d");
    expect(limiter.size).toBe(3);

    now += 2_000;
    expect(limiter.sweep()).toBe(3);
    expect(limiter.size).toBe(0);
  });
});
