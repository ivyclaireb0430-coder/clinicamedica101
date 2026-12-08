import { describe, expect, it, vi } from "vitest";

const settings: Record<string, string> = { consultEnabled: "1" };
vi.mock("@/lib/settings", async (orig) => ({
  ...(await orig<typeof import("@/lib/settings")>()),
  getSetting: vi.fn(async (k: string) => settings[k] ?? ""),
}));

const { consultOpen, splitName } = await import("@/lib/consult/store");

describe("simple konsulta (Owner, Dec 7 2026)", () => {
  it("is open when turned on, even without an AI key", async () => {
    settings.consultEnabled = "1";
    expect(await consultOpen()).toBe(true);
    settings.consultEnabled = "0";
    expect(await consultOpen()).toBe(false);
  });

  it("splits one name box into first and last name", () => {
    expect(splitName("Maria Clara Santos")).toEqual({ firstName: "Maria Clara", lastName: "Santos" });
    expect(splitName("  Juan   dela  Cruz ")).toEqual({ firstName: "Juan dela", lastName: "Cruz" });
    expect(splitName("Ana")).toEqual({ firstName: "Ana", lastName: null });
  });
});

describe("doctor-led history taking (Owner, Dec 8 2026)", () => {
  it("tells the patient Doc has a question, with only the link", async () => {
    const { patientNoticeText } = await import("@/lib/consult/store");
    const s = { firstName: "Ana", token: "tok123", videoAt: null, videoKind: null };
    const { text, subject } = patientNoticeText("question", s, "Dr. Lim");
    expect(subject).toContain("May tanong si Dr. Lim");
    expect(text).toContain("Hi Ana!");
    expect(text).toContain("/konsulta/tok123");
    expect(text).toContain("Paki-sagot");
  });
});
