import { describe, expect, it } from "vitest";

import { sanitizeDisplayName } from "../src/names.js";

describe("sanitizeDisplayName", () => {
  it("normalizes whitespace and strips control characters", () => {
    expect(sanitizeDisplayName("  Ada\n\tLovelace  ")).toBe("Ada Lovelace");
    expect(sanitizeDisplayName("zero\u0000width\u0007")).toBe("zerowidth");
  });

  it("applies unicode normalization", () => {
    expect(sanitizeDisplayName("Ａｄａ")).toBe("Ada");
  });

  it("truncates by code point without splitting emoji", () => {
    const name = "🚀".repeat(40);
    const result = sanitizeDisplayName(name);
    expect(Array.from(result)).toHaveLength(24);
    expect(result).toBe("🚀".repeat(24));
  });

  it("never returns an empty name", () => {
    expect(sanitizeDisplayName("   ")).toBe("Player");
    expect(sanitizeDisplayName("\u0000\u0001")).toBe("Player");
  });
});
