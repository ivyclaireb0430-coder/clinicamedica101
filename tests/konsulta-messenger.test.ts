import { describe, expect, it, vi } from "vitest";
import {
  findGcashRef,
  isCancel,
  plainTexts,
  readKonsultaChoice,
  startKonsulta,
  stepKonsulta,
  type KonsultaCtx,
  type KonsultaDeps,
  type KonsultaState,
} from "../src/lib/consult/messenger-flow";
import { spreadTimes } from "../src/lib/consult/messenger";

const ctx: KonsultaCtx = {
  doctorName: "Doc Irene",
  firstName: "Maria",
  hasFullName: false,
  mobile: null,
  fees: { chat: 500, video: 1000 },
  privacyUrl: "https://app.example/privacy",
  gcash: { name: "CLINICA MEDICA 101", number: "0917 123 4567", qrUrl: "https://app.example/konsulta/gcash-qr" },
};

function deps(over: Partial<KonsultaDeps> = {}): KonsultaDeps {
  return {
    videoTimes: vi.fn(async () => ["2026-12-21T06:00:00.000Z", "2026-12-21T09:00:00.000Z", "2026-12-22T06:00:00.000Z"]),
    createKonsulta: vi.fn(async () => ({ sessionId: "s1", amount: 500, emergency: false })),
    payment: vi.fn(async () => ({ due: 500, waiting: false, settled: false })),
    submitPayment: vi.fn(async () => true),
    addFileForDoctor: vi.fn(async () => undefined),
    addForDoctor: vi.fn(async () => ({ emergency: false })),
    sessionOpen: vi.fn(async () => true),
    pendingUpdates: vi.fn(async () => []),
    lastAck: vi.fn(async () => null),
    markAck: vi.fn(async () => undefined),
    ...over,
  };
}

async function run(state: KonsultaState, texts: string[], d: KonsultaDeps, c = ctx) {
  let s: KonsultaState | null = state;
  const out: string[][] = [];
  for (const text of texts) {
    const r = await stepKonsulta(c, s!, { text }, d);
    expect(r).not.toBeNull();
    out.push(plainTexts(r!.replies));
    s = r!.state;
  }
  return { state: s, out };
}

describe("Messenger konsulta: reading replies", () => {
  it("reads chat or video, typed or tapped", () => {
    expect(readKonsultaChoice({ text: "CHAT" })).toBe("CHAT");
    expect(readKonsultaChoice({ text: "chat lang po" })).toBe("CHAT");
    expect(readKonsultaChoice({ text: "video call po sana" })).toBe("VIDEO");
    expect(readKonsultaChoice({ text: "2" })).toBe("VIDEO");
    expect(readKonsultaChoice({ payload: "KONSULTA_CHAT" })).toBe("CHAT");
    expect(readKonsultaChoice({ text: "magkano po" })).toBeNull();
  });

  it("finds a GCash reference no. but not a mobile number", () => {
    expect(findGcashRef("ref no 1234 567 890123 po")).toBe("1234567890123");
    expect(findGcashRef("Ref. No. 9012-345-678901")).toBe("9012345678901");
    expect(findGcashRef("0917 123 4567")).toBeNull();
    expect(findGcashRef("bayad na po")).toBeNull();
  });

  it("knows a cancel", () => {
    expect(isCancel({ text: "huwag na po" })).toBe(true);
    expect(isCancel({ text: "cancel" })).toBe(true);
    expect(isCancel({ text: "masakit po ulo ko" })).toBe(false);
  });
});

describe("Messenger konsulta: chat version, pay first", () => {
  it("asks chat or video with both prices and GCash", () => {
    const r = startKonsulta(ctx);
    const t = plainTexts(r.replies).join("\n");
    expect(t).toContain("dito mismo sa Messenger");
    expect(t).toContain("₱500");
    expect(t).toContain("₱1,000");
    expect(t).toContain("GCash");
    expect(r.state).toEqual({ step: "CHOOSE" });
  });

  it("collects details, consent, then asks for the GCash payment before anything goes to Doc", async () => {
    const d = deps();
    const { state, out } = await run({ step: "CHOOSE" }, ["chat", "Maria Santos", "0917 555 1234", "3 araw na po masakit ang ulo ko", "oo"], d);
    expect(out[1][0]).toMatch(/mobile number/);
    expect(out[3][0]).toMatch(/Privacy Notice/);
    expect(out[4][0]).toContain("₱500");
    expect(out[4][0]).toContain("0917 123 4567");
    expect(out[4][0]).toMatch(/screenshot|reference no/);
    expect(d.createKonsulta).toHaveBeenCalledWith(expect.objectContaining({ choice: "CHAT", name: "Maria Santos", mobile: "09175551234", concern: "3 araw na po masakit ang ulo ko" }));
    expect(state).toEqual({ step: "OPEN", sessionId: "s1" });
  });

  it("skips what the chat already knows", async () => {
    const d = deps();
    const { out } = await run({ step: "CHOOSE" }, ["chat"], d, { ...ctx, hasFullName: true, mobile: "09170000000" });
    expect(out[0][0]).toMatch(/Ikuwento/);
  });

  it("keeps asking for payment until a reference no. or screenshot comes", async () => {
    const d = deps();
    const r1 = await stepKonsulta(ctx, { step: "OPEN", sessionId: "s1" }, { text: "paano po magbayad?" }, d);
    expect(plainTexts(r1!.replies)[0]).toMatch(/Para po ma-check namin ang bayad/);
    expect(d.submitPayment).not.toHaveBeenCalled();

    const r2 = await stepKonsulta(ctx, { step: "OPEN", sessionId: "s1" }, { text: "ref 1012 345 678901" }, d);
    expect(d.submitPayment).toHaveBeenCalledWith("s1", { reference: "1012345678901", imageUrl: undefined });
    expect(plainTexts(r2!.replies)[0]).toMatch(/Iche-check po ito ng staff/);

    const d2 = deps();
    await stepKonsulta(ctx, { step: "OPEN", sessionId: "s1" }, { imageUrl: "https://cdn.example/receipt.jpg" }, d2);
    expect(d2.submitPayment).toHaveBeenCalledWith("s1", { reference: null, imageUrl: "https://cdn.example/receipt.jpg" });
  });

  it("after paying, every message goes to Doc, with one short acknowledgement", async () => {
    const d = deps({ payment: vi.fn(async () => ({ due: 0, waiting: false, settled: true })) });
    const r = await stepKonsulta(ctx, { step: "OPEN", sessionId: "s1" }, { text: "may lagnat din po ako kagabi" }, d);
    expect(d.addForDoctor).toHaveBeenCalledWith("s1", "may lagnat din po ako kagabi");
    expect(plainTexts(r!.replies)[0]).toMatch(/Naipasa ko na po kay Doc Irene/);

    const d2 = deps({ payment: vi.fn(async () => ({ due: 0, waiting: false, settled: true })), lastAck: vi.fn(async () => new Date()) });
    const r2 = await stepKonsulta(ctx, { step: "OPEN", sessionId: "s1" }, { text: "salamat po" }, d2);
    expect(r2!.replies).toEqual([]);
  });

  it("shows Doc's answer in the chat", async () => {
    const d = deps({
      payment: vi.fn(async () => ({ due: 0, waiting: false, settled: true })),
      pendingUpdates: vi.fn(async () => ["👩‍⚕️ Sagot ni Doc Irene:\n\nUminom po ng maraming tubig."]),
    });
    const r = await stepKonsulta(ctx, { step: "OPEN", sessionId: "s1" }, { text: "ok" }, d);
    expect(plainTexts(r!.replies)).toEqual(["👩‍⚕️ Sagot ni Doc Irene:\n\nUminom po ng maraming tubig."]);
  });

  it("an emergency stops the konsulta and points to the ER", async () => {
    const d = deps({ payment: vi.fn(async () => ({ due: 0, waiting: false, settled: true })), addForDoctor: vi.fn(async () => ({ emergency: true })) });
    const r = await stepKonsulta(ctx, { step: "OPEN", sessionId: "s1" }, { text: "hirap po akong huminga" }, d);
    expect(plainTexts(r!.replies)[0]).toMatch(/emergency room|911/);
    expect(r!.state).toBeNull();
  });

  it("a konsulta Doc closed goes back to the usual replies", async () => {
    const d = deps({ sessionOpen: vi.fn(async () => false) });
    expect(await stepKonsulta(ctx, { step: "OPEN", sessionId: "s1" }, { text: "hello" }, d)).toBeNull();
  });
});

describe("Messenger konsulta: video call", () => {
  it("offers open times, takes the pick, and asks for the video fee", async () => {
    const d = deps({ createKonsulta: vi.fn(async () => ({ sessionId: "s2", amount: 1000, emergency: false })) });
    const r1 = await stepKonsulta({ ...ctx, hasFullName: true, mobile: "09170000000" }, { step: "CHOOSE" }, { text: "video" }, d);
    expect(r1!.state).toMatchObject({ step: "TIME" });
    expect(plainTexts(r1!.replies)[0]).toMatch(/1️⃣/);
    const { out, state } = await run(r1!.state!, ["2", "ubo na 2 linggo", "opo"], d, { ...ctx, hasFullName: true, mobile: "09170000000" });
    expect(out[0][0]).toMatch(/Noted po: video call/);
    expect(d.createKonsulta).toHaveBeenCalledWith(expect.objectContaining({ choice: "VIDEO", videoAt: "2026-12-21T09:00:00.000Z" }));
    expect(out[2][0]).toContain("₱1,000");
    expect(state).toEqual({ step: "OPEN", sessionId: "s2" });
  });

  it("no time fits: Doc offers another", async () => {
    const d = deps();
    const { out } = await run({ step: "TIME", options: ["2026-12-21T06:00:00.000Z"] }, ["iba"], d, { ...ctx, hasFullName: true, mobile: "09170000000" });
    expect(out[0][0]).toMatch(/mag-aalok ng ibang oras/);
  });
});

describe("Messenger konsulta: leaving", () => {
  it("can be cancelled before paying details are done", async () => {
    const r = await stepKonsulta(ctx, { step: "NAME", choice: "CHAT" }, { text: "huwag na po" }, deps());
    expect(r!.state).toBeNull();
  });

  it("a long question while choosing goes to the usual replies", async () => {
    const r = await stepKonsulta(ctx, { step: "CHOOSE" }, { text: "Doc ano po ba ang pinagkaiba ng chat sa video, kasi po malayo ako at matanda na ang nanay ko?" }, deps());
    expect(r).toBeNull();
  });
});

describe("spreadTimes", () => {
  it("takes the soonest and spreads over days", () => {
    const days = [
      { slots: ["2026-12-21T01:00:00.000Z", "2026-12-21T08:00:00.000Z"] },
      { slots: ["2026-12-22T01:00:00.000Z"] },
      { slots: ["2026-12-23T01:00:00.000Z"] },
      { slots: ["2026-12-24T01:00:00.000Z"] },
    ];
    expect(spreadTimes(days)).toEqual(["2026-12-21T01:00:00.000Z", "2026-12-21T08:00:00.000Z", "2026-12-22T01:00:00.000Z", "2026-12-23T01:00:00.000Z"]);
  });
});

describe("small talk", () => {
  it("ok po and salamat don't flag the konsulta for Doc", async () => {
    const { isSmallTalk } = await import("../src/lib/consult/messenger-flow");
    expect(isSmallTalk("ok po")).toBe(true);
    expect(isSmallTalk("Salamat po doc 🙏")).toBe(true);
    expect(isSmallTalk("ok po pero masakit pa rin")).toBe(false);
    const d = deps({ payment: vi.fn(async () => ({ due: 0, waiting: false, settled: true })) });
    await stepKonsulta(ctx, { step: "OPEN", sessionId: "s1" }, { text: "salamat po" }, d);
    expect(d.addForDoctor).not.toHaveBeenCalled();
  });
});

describe("the app stays", () => {
  it("the first message also offers the CM Konsulta app link", () => {
    const t = plainTexts(startKonsulta({ ...ctx, appUrl: "https://app.example/k/abc" }).replies).join("\n");
    expect(t).toContain("CM Konsulta app");
    expect(t).toContain("https://app.example/k/abc");
  });
});
