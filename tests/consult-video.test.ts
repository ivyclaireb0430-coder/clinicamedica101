import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/settings", async (orig) => ({
  ...(await orig<typeof import("@/lib/settings")>()),
  getSetting: vi.fn(async (k: string) => ({ consultMeetLink: "https://meet.google.com/abc-defg-hij", consultZoomLink: "" })[k] ?? ""),
}));

const { safeVideoUrl, videoLinkFor } = await import("@/lib/consult/store");

describe("konsulta video call links", () => {
  it("accepts only plain https links", () => {
    expect(safeVideoUrl(" https://meet.google.com/abc-defg-hij ")).toBe("https://meet.google.com/abc-defg-hij");
    expect(safeVideoUrl("http://zoom.us/j/1")).toBeNull();
    expect(safeVideoUrl("javascript:alert(1)")).toBeNull();
    expect(safeVideoUrl("https://user:pw@zoom.us/j/1")).toBeNull();
    expect(safeVideoUrl("not a link")).toBeNull();
  });

  it("makes a new private Jitsi room each time", async () => {
    const a = await videoLinkFor("JITSI");
    const b = await videoLinkFor("JITSI");
    expect(a).toMatch(/^https:\/\/meet\.jit\.si\/ClinicaMedica101-[0-9a-f]{24}$/);
    expect(a).not.toBe(b);
  });

  it("uses the doctor's saved Meet link, and nothing when Zoom is not set", async () => {
    expect(await videoLinkFor("MEET")).toBe("https://meet.google.com/abc-defg-hij");
    expect(await videoLinkFor("ZOOM")).toBeNull();
    expect(await videoLinkFor("OTHER", "https://us05web.zoom.us/j/123?pwd=x")).toBe("https://us05web.zoom.us/j/123?pwd=x");
    expect(await videoLinkFor("OTHER", "")).toBeNull();
  });
});
