import { describe, expect, it } from "vitest";
import { addClinicHours, clinicHoursText, parseVideoOptions, replyClockStart, replyDueFrom, replyPromiseText, videoEnd } from "@/lib/consult/schedule";
import { patientNoticeText } from "@/lib/consult/store";
import { manilaToUtc } from "@/lib/time";

// Doc's clinic schedule in the seed: 2pm–9pm every day.
const daily = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startTime: "14:00", endTime: "21:00" }));

describe("reply time in clinic hours", () => {
  it("counts only clinic hours: paid at 3pm, 7 hours → 3pm the next day", () => {
    expect(addClinicHours(manilaToUtc("2026-12-01", "15:00"), 7, daily, [])).toEqual(manilaToUtc("2026-12-02", "15:00"));
  });

  it("paid at night or in the morning starts at the next opening", () => {
    expect(addClinicHours(manilaToUtc("2026-12-01", "23:30"), 7, daily, [])).toEqual(manilaToUtc("2026-12-02", "21:00"));
    expect(addClinicHours(manilaToUtc("2026-12-02", "09:00"), 2, daily, [])).toEqual(manilaToUtc("2026-12-02", "16:00"));
  });

  it("skips closed dates", () => {
    expect(addClinicHours(manilaToUtc("2026-12-24", "20:00"), 2, daily, ["2026-12-25"])).toEqual(manilaToUtc("2026-12-26", "15:00"));
  });

  it("uses plain hours when there is no schedule", () => {
    const from = manilaToUtc("2026-12-01", "23:00");
    expect(addClinicHours(from, 24, [], [])).toEqual(new Date(from.getTime() + 24 * 3_600_000));
  });
});

describe("reply time counted 24 hours (chat konsulta is open day and night)", () => {
  it("paid at 11:30pm, 7 hours → 6:30am, not the next clinic opening", () => {
    const t = { hours: 7, rules: daily, blockedDates: ["2026-12-02"], allHours: true };
    expect(replyDueFrom(manilaToUtc("2026-12-01", "23:30"), t)).toEqual(manilaToUtc("2026-12-02", "06:30"));
  });

  it("clinic hours stay the default", () => {
    const t = { hours: 7, rules: daily, blockedDates: [] };
    expect(replyDueFrom(manilaToUtc("2026-12-01", "23:30"), t)).toEqual(manilaToUtc("2026-12-02", "21:00"));
  });

  it("tells the patient which way it is counted", () => {
    expect(replyPromiseText(7)).toBe("sa loob ng 7 oras ng clinic");
    expect(replyPromiseText(7, true)).toBe("sa loob ng 7 oras");
  });
});

describe("when the reply clock starts", () => {
  const submittedAt = manilaToUtc("2026-12-01", "10:00");
  const confirmed = manilaToUtc("2026-12-01", "15:00");

  it("waits for the GCash confirmation with pay-first on", () => {
    expect(replyClockStart({ status: "SUBMITTED", submittedAt }, [{ kind: "CHAT", status: "PENDING", reviewedAt: null }], true)).toBeNull();
    expect(replyClockStart({ status: "SUBMITTED", submittedAt }, [{ kind: "CHAT", status: "CONFIRMED", reviewedAt: confirmed }], true)).toEqual(confirmed);
  });

  it("starts at sending when the konsulta is free, and not before sending", () => {
    expect(replyClockStart({ status: "SUBMITTED", submittedAt }, [], true)).toEqual(submittedAt);
    expect(replyClockStart({ status: "ACTIVE", submittedAt: null }, [], true)).toBeNull();
    expect(replyClockStart({ status: "SENT", submittedAt }, [], true)).toBeNull();
  });

  it("waits while the video call time is not agreed yet", () => {
    const paid = [{ kind: "CHAT", status: "CONFIRMED", reviewedAt: confirmed }];
    expect(replyClockStart({ status: "SUBMITTED", submittedAt, videoStatus: "PROPOSED" }, paid, true)).toBeNull();
    expect(replyClockStart({ status: "SUBMITTED", submittedAt, videoStatus: "DECLINED" }, paid, true)).toBeNull();
  });

  it("after a video call, counts from the end of the call", () => {
    const videoAt = manilaToUtc("2026-12-02", "16:00");
    const s = { status: "SUBMITTED", submittedAt, videoAt, videoEndAt: manilaToUtc("2026-12-02", "16:30") };
    expect(replyClockStart(s, [{ kind: "CHAT", status: "CONFIRMED", reviewedAt: confirmed }], true)).toEqual(manilaToUtc("2026-12-02", "16:30"));
    expect(videoEnd({ videoAt, videoEndAt: null })).toEqual(manilaToUtc("2026-12-02", "16:30"));
  });
});

describe("video call offers", () => {
  it("reads the offered times and ignores junk", () => {
    expect(parseVideoOptions('["2026-12-02T08:00:00.000Z","nope"]')).toEqual([new Date("2026-12-02T08:00:00.000Z")]);
    expect(parseVideoOptions("not json")).toEqual([]);
    expect(parseVideoOptions(null)).toEqual([]);
  });
});

describe("patient texts", () => {
  it("asks the patient to pick a time when Doc offers a video call", () => {
    const { text } = patientNoticeText("video-proposed", { firstName: "Ana", token: "tok", videoAt: null }, "Dr. Lim");
    expect(text).toContain("Pumili");
    expect(text).toContain("/konsulta/tok");
  });

  const s = { firstName: "Ana", token: "tok", videoAt: manilaToUtc("2026-12-02", "16:00") };

  it("tells the video call date and time, with no link to the call itself", () => {
    const { text, subject } = patientNoticeText("video", s, "Dr. Lim", { minutes: 30 });
    expect(text).toContain("Dec 2");
    expect(text).toContain("4:00");
    expect(text).toContain("30 minuto");
    expect(subject).toContain("Kumpirmado");
    expect(text).not.toMatch(/meet\.|zoom\.|jit\.si/);
  });

  it("tells by when Doc's reply and e-reseta come after payment", () => {
    const { text } = patientNoticeText("paid", s, "Dr. Lim", { replyDue: manilaToUtc("2026-12-02", "15:00") });
    expect(text).toContain("e-reseta");
    expect(text).toContain("Dec 2");
  });

  it("describes the clinic hours with English day names", () => {
    expect(clinicHoursText(daily)).toBe("Daily 2:00 PM–9:00 PM");
    expect(clinicHoursText([{ weekday: 1, startTime: "09:00", endTime: "12:00" }])).toBe("Mon 9:00 AM–12:00 PM");
  });
});
