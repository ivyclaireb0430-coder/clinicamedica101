import { describe, expect, it } from "vitest";
import { isStaleAppError, STALE_FILE_RELOAD_SCRIPT } from "../src/lib/reload-once";

describe("isStaleAppError", () => {
  it("spots missing app files from an older version", () => {
    const chunk = new Error("Loading chunk 123 failed.");
    chunk.name = "ChunkLoadError";
    expect(isStaleAppError(chunk)).toBe(true);
    expect(isStaleAppError(new Error("Failed to load chunk /_next/static/chunks/abc.js"))).toBe(true);
    expect(isStaleAppError(new Error("Loading CSS chunk 7 failed"))).toBe(true);
    expect(isStaleAppError(new Error('Failed to find Server Action "abc". This request might be from an older or newer deployment.'))).toBe(true);
  });
  it("leaves other errors alone", () => {
    expect(isStaleAppError(new TypeError("Cannot read properties of undefined (reading 'name')"))).toBe(false);
    expect(isStaleAppError(null)).toBe(false);
  });
  it("inline script is valid JavaScript", () => {
    expect(() => new Function(STALE_FILE_RELOAD_SCRIPT)).not.toThrow();
  });
});
