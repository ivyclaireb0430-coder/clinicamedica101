import { describe, expect, it } from "vitest";
import { dropOffOf } from "../src/lib/chat-funnel";
import { GUIDE_MARK } from "../src/lib/messenger/guide";

describe("where Messenger leads stop (owner, Dec 20 2026)", () => {
  it("reads the last message", () => {
    expect(dropOffOf(undefined)).toBe("no_reply");
    expect(dropOffOf({ direction: "IN", text: "magkano po" })).toBe("no_reply");
    expect(dropOffOf({ direction: "OUT", text: `x ${GUIDE_MARK.greet}` })).toBe("after_first_question");
    expect(dropOffOf({ direction: "OUT", text: `x ${GUIDE_MARK.taste}` })).toBe("after_choice_question");
    expect(dropOffOf({ direction: "OUT", text: "Ito po 👇\nhttps://app.clinicamedica101.org/b/Xy12ab9" })).toBe("after_link");
    expect(dropOffOf({ direction: "OUT", text: "Salamat po!" })).toBe("after_other_reply");
  });
});
