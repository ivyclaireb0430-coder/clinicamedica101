import { afterEach, describe, expect, it } from "vitest";
import { canMessengerCall, defaultVideoKind, pageMessengerUrl, patientNoticeText, videoLinkFor } from "@/lib/consult/store";
import { manilaToUtc } from "@/lib/time";

const page = process.env.FB_PAGE_USERNAME;
afterEach(() => {
  if (page === undefined) delete process.env.FB_PAGE_USERNAME;
  else process.env.FB_PAGE_USERNAME = page;
});

describe("Messenger video call for konsulta", () => {
  it("uses the clinic Page's m.me link, or none when the Page username is not set", async () => {
    process.env.FB_PAGE_USERNAME = "clinicamedica101";
    expect(pageMessengerUrl()).toBe("https://m.me/clinicamedica101");
    expect(await videoLinkFor("MESSENGER")).toBe("https://m.me/clinicamedica101");
    process.env.FB_PAGE_USERNAME = "";
    expect(pageMessengerUrl()).toBeNull();
    process.env.FB_PAGE_USERNAME = "bad name/../x";
    expect(pageMessengerUrl()).toBeNull();
  });

  it("needs the patient's Messenger chat with the Page", () => {
    expect(canMessengerCall({ psid: "123" })).toBe(true);
    expect(canMessengerCall({ psid: null })).toBe(false);
    expect(canMessengerCall(null)).toBe(false);
  });

  it("starts on the default in settings, and falls back to Zoom, Meet or Jitsi for a patient with no Messenger", () => {
    expect(defaultVideoKind("MESSENGER", { meetLink: "", zoomLink: "https://zoom.us/j/1", messenger: true })).toBe("MESSENGER");
    expect(defaultVideoKind("MESSENGER", { meetLink: "", zoomLink: "https://zoom.us/j/1", messenger: false })).toBe("ZOOM");
    expect(defaultVideoKind("MESSENGER", { meetLink: "", zoomLink: "", messenger: false })).toBe("JITSI");
    expect(defaultVideoKind("ZOOM", { meetLink: "https://meet.google.com/x", zoomLink: "https://zoom.us/j/1", messenger: true })).toBe("ZOOM");
    expect(defaultVideoKind("ZOOM", { meetLink: "https://meet.google.com/x", zoomLink: "", messenger: true })).toBe("MEET");
  });

  it("tells the patient Doc will call in Messenger, to allow the call, and the Page link", () => {
    process.env.FB_PAGE_USERNAME = "clinicamedica101";
    const s = { firstName: "Ana", token: "tok", videoAt: manilaToUtc("2026-12-02", "16:00"), videoKind: "MESSENGER" };
    for (const kind of ["video", "video-reminder", "video-paid"] as const) {
      const { text, subject } = patientNoticeText(kind, s, "Dr. Lim", { minutes: 30 });
      expect(text).toContain("Messenger");
      expect(text).toContain("Allow");
      expect(text).toContain("https://m.me/clinicamedica101");
      expect(text).toContain("Dec 2");
      expect(text).not.toMatch(/zoom\.|meet\.|jit\.si/);
      expect(subject).toContain(kind === "video-paid" ? "bayad" : "Messenger");
    }
    expect(patientNoticeText("video-proposed", s, "Dr. Lim").text).toContain("Messenger video call");
  });

  it("keeps the link wording for Zoom and other link calls", () => {
    const s = { firstName: "Ana", token: "tok", videoAt: manilaToUtc("2026-12-02", "16:00"), videoKind: "ZOOM" };
    expect(patientNoticeText("video", s, "Dr. Lim").text).toContain("Sumali sa video call");
    expect(patientNoticeText("video", { ...s, videoKind: null }, "Dr. Lim").text).toContain("Sumali sa video call");
  });
});
