import { describe, expect, it } from "vitest";
import { GUIDE_MARK, guideStage, isChoiceKeyword, guideTexts, pickFacts, readChoice, type GuideInput } from "../src/lib/messenger/guide";

const base: GuideInput = {
  stage: "greet",
  text: "pano po",
  patientText: "pano po",
  firstName: "Arnel",
  docGreeting: false,
  docGreetingText: "Hello po {first_name}, si Doc Irene po ito",
  teamGreetingText: "Hello po {first_name}, team po ito ni Doc",
  consultFee: "₱1,000",
  times: "Bukas (Biyernes) 2 PM",
  link: "https://app.example/b/abc",
  konsultaLink: "https://app.example/k/abc",
  chatFee: "₱500",
  videoFee: "₱1,000",
};

const links = (texts: string[]) => texts.join("\n").match(/https?:\/\//g)?.length ?? 0;

describe("guided chat", () => {
  it("greets with the team's greeting and a question, no link", () => {
    const t = guideTexts(base)!;
    expect(t[0]).toBe("Hello po Arnel, team po ito ni Doc");
    expect(t[1]).toContain(GUIDE_MARK.greet);
    expect(links(t)).toBe(0);
  });

  it("uses Doc's greeting only when approved", () => {
    expect(guideTexts({ ...base, docGreeting: true })![0]).toContain("si Doc Irene po ito");
  });

  it("answers a first price question without a price", () => {
    const t = guideTexts({ ...base, planInquiry: true })!;
    expect(t[1]).toContain("si Doc mismo ang magsasabi");
    expect(t.join(" ")).not.toMatch(/₱/);
  });

  it("gives facts that fit the concern, then asks Makati or online, no link", () => {
    const t = guideTexts({ ...base, stage: "taste", patientText: "9 years na po ako dialysis, mataas BP" })!;
    expect(t[0]).toContain("dialysis po ang gumagawa");
    expect(t[0]).toContain("BP");
    expect(t[2]).toContain(GUIDE_MARK.taste);
    expect(links(t)).toBe(0);
  });

  it("gives a general fact when no condition is named", () => {
    expect(pickFacts("masakit po ulo ko")).toHaveLength(1);
  });

  it("sends one link after the choice", () => {
    const online = guideTexts({ ...base, stage: "choose", text: "malayo po ako, online na lang" })!;
    expect(links(online)).toBe(1);
    expect(online.join(" ")).toContain("/k/abc");
    const makati = guideTexts({ ...base, stage: "choose", text: "Pupunta ako sa Makati" })!;
    expect(links(makati)).toBe(1);
    expect(makati.join(" ")).toContain("/b/abc");
    expect(makati.join(" ")).toContain("Bukas (Biyernes) 2 PM");
  });

  it("falls back when the choice isn't clear, or for an emergency", () => {
    expect(guideTexts({ ...base, stage: "choose", text: "ano po ang ginagawa nyo" })).toBeNull();
    expect(guideTexts({ ...base, text: "hindi po makahinga, nahimatay" })).toBeNull();
  });

  it("reads the step from the sent texts", () => {
    expect(guideStage([])).toBe("greet");
    expect(guideStage([`x ${GUIDE_MARK.greet}`])).toBe("taste");
    expect(guideStage([`x ${GUIDE_MARK.greet}`, `y ${GUIDE_MARK.taste}`])).toBe("choose");
    expect(guideStage([`z ${GUIDE_MARK.choose}`])).toBe("done");
  });

  it("reads the choice", () => {
    expect(readChoice("MAKATI")).toBe("makati");
    expect(readChoice("online po")).toBe("online");
    expect(readChoice("malayo po ako sa Makati")).toBe("online");
    expect(readChoice("ok")).toBeNull();
  });
});

describe("guided chat in Doc's voice (owner, Dec 10 2026)", () => {
  const doc = { ...base, docGreeting: true };
  it("speaks as Doc in every step, with no promise or diagnosis", () => {
    const all = [
      ...guideTexts(doc)!,
      ...guideTexts({ ...doc, stage: "taste", patientText: "dialysis" })!,
      ...guideTexts({ ...doc, stage: "choose", text: "online" })!,
      ...guideTexts({ ...doc, stage: "choose", text: "makati" })!,
    ].join("\n");
    expect(all).toContain("matulungan ko kayo");
    expect(all).toContain("ako mismo ang magpapaliwanag");
    expect(all).toContain("chat konsulta sa akin");
    expect(all).toContain("Nasa Centuria Medical Makati po ako");
    expect(all).not.toMatch(/kay Doc|ni Doc|si Doc mismo/);
    expect(all).not.toMatch(/gagaling|garantisado|sigurado/i);
  });
});

describe("asthma patikim (owner, Dec 10 2026)", () => {
  it("gives the asthma fact", () => {
    expect(pickFacts("asawa ko po may asma, pabalik balik lang")[0]).toContain("asthma");
  });
});

describe("isChoiceKeyword (free MAKATI / ONLINE reply, Dec 19 2026)", () => {
  it("answers just the word, at any step", () => {
    expect(isChoiceKeyword("greet", "MAKATI")).toBe(true);
    expect(isChoiceKeyword("taste", "online po 😊")).toBe(true);
  });
  it("answers any choice once the guided question was asked", () => {
    expect(isChoiceKeyword("choose", "malayo po ako, online na lang")).toBe(true);
  });
  it("leaves longer messages to the AI before the question was asked", () => {
    expect(isChoiceKeyword("greet", "may clinic po ba kayo sa QC?")).toBe(false);
    expect(isChoiceKeyword("taste", "pwede po ba pumunta bukas, masakit ulo ko")).toBe(false);
  });
  it("never for no choice or an emergency", () => {
    expect(isChoiceKeyword("choose", "salamat po")).toBe(false);
    expect(isChoiceKeyword("choose", "hirap po huminga, online po")).toBe(false);
  });
});
