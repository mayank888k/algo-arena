import { MAX_NAME_LENGTH } from "@algo-arena/shared";

function stripControlCharacters(input: string): string {
  let output = "";
  for (const character of input) {
    const code = character.codePointAt(0) ?? 0;
    const isControl = code <= 0x1f || (code >= 0x7f && code <= 0x9f);
    if (!isControl) output += character;
  }
  return output;
}

/**
 * Normalize a display name: strip control characters, collapse whitespace,
 * truncate by code point (never split a surrogate pair), and never return empty.
 */
export function sanitizeDisplayName(raw: string): string {
  const normalized = stripControlCharacters(raw.normalize("NFKC").replace(/\s+/g, " "))
    .replace(/ {2,}/g, " ")
    .trim();
  const clipped = Array.from(normalized).slice(0, MAX_NAME_LENGTH).join("").trim();
  return clipped.length > 0 ? clipped : "Player";
}
