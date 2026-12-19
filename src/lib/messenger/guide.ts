import { isConsultEmergency } from "../consult/ai";

// Owner, Dec 10 2026: ad leads still didn't book or tap the links. In the real chats, patients told personal
// stories ("9 years na po ako dialysis, pwede pa po ba gumaling? malayo po ako, kulang budget") and got one long
// text with 2 or 3 links, no empathy and no question back. The owner asked for replies that sound like a person
// who cares: greet (Doc's greeting, then her team), ask about their concern, give 1 or 2 correct general facts
// ("patikim") to engage them, then invite them to schedule, with one link only, after they choose Makati or online.
// Never a diagnosis, a medicine or a promise of recovery.

export type GuideStage = "greet" | "taste" | "choose" | "done";

/** Markers to tell from the chat's own sent messages which step it is on. */
export const GUIDE_MARK = {
  greet: "Ano po ang pangunahing concern ninyo",
  taste: "Reply lang po ng MAKATI o ONLINE",
  choose: "Mabilis lang po ito",
} as const;

/** The next step, from the texts already sent to this chat. Pure, for tests. */
export function guideStage(sentTexts: string[]): GuideStage {
  const has = (mark: string) => sentTexts.some((t) => t.includes(mark));
  if (has(GUIDE_MARK.choose)) return "done";
  if (has(GUIDE_MARK.taste)) return "choose";
  if (has(GUIDE_MARK.greet)) return "taste";
  return "greet";
}

/** General, correct health facts for the "patikim", by condition. Not personal advice. */
const FACTS: { re: RegExp; fact: string }[] = [
  {
    re: /\b(dialysis|dialisis|dayalysis|dyalysis|ckd|kidney|kidneys|bato)\b/i,
    fact: "Ang dialysis po ang gumagawa ng trabaho ng kidneys sa paglilinis ng dugo, pero hindi nito ginagamot ang dahilan kung bakit nasira ang kidneys. Ang pinakakaraniwang sanhi ng CKD ay diabetes at high blood pressure, kaya mahalagang ma-check kung kontrolado ang mga ito.",
  },
  {
    re: /\b(creatinine|creatinin|crea|egfr)\b/i,
    fact: "Ang creatinine po ay sukatan lang kung gaano kahusay naglilinis ang kidneys. Mahalagang malaman kung ano ang sanhi ng pagtaas nito, dahil iyon ang tinututukan sa plano.",
  },
  {
    re: /\b(bp|blood pressure|high blood|highblood|hypertension|altapresyon|presyon)\b/i,
    fact: "Normal po na minsan hindi sapat ang isang gamot sa BP. Nakakaapekto rin dito ang alat sa pagkain, tulog, timbang, at ibang sakit gaya ng sakit sa kidneys. Kapag hindi kontrolado ang BP, puwedeng lalong masira ang kidneys at puso.",
  },
  {
    re: /\b(diabetes|diabetic|sugar|asukal|hba1c|insulin)\b/i,
    fact: "Ang HbA1c po ang nagpapakita ng average ng blood sugar ninyo sa nakaraang mga 3 buwan, kaya mas malinaw itong sukatan kaysa sa isang sugar test lang.",
  },
  {
    re: /\b(fatty liver|atay|liver)\b/i,
    fact: "Madalas po ay walang nararamdaman ang may fatty liver. Malaki ang epekto ng pagkain, timbang, at blood sugar dito, at puwede pa itong bumuti kapag naagapan.",
  },
  {
    re: /\b(puso|heart|bara|barado|blockage|angina|cholesterol)\b/i,
    fact: "Marami po ang may bara sa ugat na walang sintomas hanggang lumala. Ang pangunahing risk ay mataas na BP, cholesterol, blood sugar, at paninigarilyo.",
  },
  {
    re: /\b(asthma|asma|hika|hingal|hinihingal|inhaler|nebulizer|nebuliz\w*)\b/i,
    fact: "Hindi po lahat ng hingal o ubo na pabalik-balik ay asthma lang. Minsan po may kasabay o ibang dahilan, gaya ng pulmonya, problema sa puso, o tubig sa baga, kaya mahalagang malaman ang totoong ugat at ang mga trigger, hindi lang ang pag-inhaler kapag sumumpong.",
  },
  {
    re: /\b(stroke|tia|na-?stroke|mild stroke)\b/i,
    fact: "Ang high blood pressure po ang pinakamalaking risk factor ng stroke, kaya mahalaga ang regular na pag-check at pagkontrol nito.",
  },
];

const GENERAL_FACT =
  "Madalas po, iba-iba ang puwedeng dahilan ng parehong nararamdaman, kaya mahalagang makita ang labs at kasaysayan ninyo para malaman ang ugat ng problema, hindi lang ang sintomas.";

/** 1 or 2 facts that fit what the patient said (all their messages), or a general one. Pure, for tests. */
export function pickFacts(patientText: string, max = 2): string[] {
  const found = FACTS.filter((f) => f.re.test(patientText)).map((f) => f.fact);
  return found.length ? found.slice(0, max) : [GENERAL_FACT];
}

const MAKATI = /\b(makati|face ?to ?face|f2f|personal|pupunta|punta|pumunta|clinic|malapit|near)\b/i;
const ONLINE =
  /\b(online|on-line|video ?call|vcall|chat|zoom|malayo|probinsya|probinsiya|abroad|hindi (po )?(ako |kami )?(makakapunta|makapunta)|di (po )?(ako |kami )?(makakapunta|makapunta)|sa bahay)\b/i;

/** "makati", "online" or null from the patient's answer. Online wins when both appear ("malayo sa Makati"). */
export function readChoice(text: string): "makati" | "online" | null {
  if (ONLINE.test(text)) return "online";
  if (MAKATI.test(text)) return "makati";
  return null;
}

/** Just the word MAKATI or ONLINE (with "po", punctuation or an emoji), as the guided question and Botcake keyword replies ask. */
const CHOICE_WORD = /^\s*(makati|online)(\s+(po|na lang|na lang po|nalang|po sana))?[\s.!😊🙏👍]*$/i;

/**
 * Owner, Dec 19 2026: the answer to "MAKATI o ONLINE?" gets its link reply for free, without the AI. Only when the
 * guided question was asked in this chat (stage "choose") or the message is just the word; anything longer that a
 * lead writes still goes to the AI. Pure, for tests.
 */
export function isChoiceKeyword(stage: GuideStage, text: string): boolean {
  if (isConsultEmergency(text) || !readChoice(text)) return false;
  return stage === "choose" || CHOICE_WORD.test(text);
}

export type GuideInput = {
  stage: GuideStage;
  text: string;
  /** All the patient's messages in this chat, joined (to pick facts). */
  patientText: string;
  firstName?: string;
  /** The patient asked about price, sessions or confinement. */
  planInquiry?: boolean;
  /** Doc's own greeting (only once Doc has approved the wording, Settings → Messenger). */
  docGreeting: boolean;
  docGreetingText: string;
  teamGreetingText: string;
  consultFee: string;
  times: string;
  link: string | null;
  konsultaLink: string | null;
  chatFee: string;
  videoFee: string;
};

function name(t: string, firstName?: string): string {
  return firstName ? t.replace(/\{first_name\}/g, firstName) : t.replace(/,?\s*\{first_name\}/g, "");
}

/** The guided replies (one or more short messages) for this step, or null to fall back to the usual reply. Pure. */
export function guideTexts(g: GuideInput): string[] | null {
  if (g.stage === "done" || isConsultEmergency(g.text)) return null;
  // Owner, Dec 10 2026: once Doc approves (Settings → Messenger), every guided reply is in Doc's own voice.
  const doc = g.docGreeting;

  if (g.stage === "greet") {
    const greeting = name(doc ? g.docGreetingText : g.teamGreetingText, g.firstName).trim();
    // Asked the price first: say who gives it, then still ask about their concern.
    const price = !g.planInquiry
      ? ""
      : doc
        ? "Ang eksaktong plano at presyo po ay ako mismo ang magsasabi pagkatapos kong makita ang kaso ninyo, para hindi kayo magbayad para sa hindi ninyo kailangan.\n\n"
        : "Ang eksaktong plano at presyo po ay si Doc mismo ang magsasabi pagkatapos niyang makita ang kaso ninyo, para hindi kayo magbayad para sa hindi ninyo kailangan.\n\n";
    const lead = doc ? "Para po matulungan ko kayo nang tama." : "Para po matulungan namin kayo nang tama.";
    return [greeting, `${price}${lead} ${GUIDE_MARK.greet}, at gaano na po ito katagal? 😊`];
  }

  if (g.stage === "taste") {
    const facts = pickFacts(g.patientText);
    return [
      `Salamat po sa pagkuwento. Para po malinawan kayo, ito po ang madalas hindi naipapaliwanag:\n\n${facts.join("\n\n")}`,
      doc
        ? "Pero iba-iba po ang bawat kaso, kaya kailangan ko po munang makita ang labs ninyo bago ako magsabi ng kahit ano tungkol sa inyo. Sa consultation, ako mismo ang magpapaliwanag kung ano ang puwedeng gawin, at magkano, bago pa kayo magdesisyon. Walang obligasyon po."
        : "Kaya po mahalagang makita ni Doc Irene ang labs ninyo. Siya po mismo ang magpapaliwanag kung ano ang puwedeng gawin sa kaso ninyo, at magkano, bago pa kayo magdesisyon. Walang obligasyon po.",
      `Malapit po ba kayo sa Makati, o mas okay kung online na lang po tayo mag-usap? ${GUIDE_MARK.taste} 😊`,
    ];
  }

  // stage "choose"
  const choice = readChoice(g.text);
  if (choice === "online" && g.konsultaLink) {
    return [
      doc
        ? `Sige po, para hindi na kayo bumiyahe pa. ${g.chatFee} lang po ang chat konsulta sa akin, o ${g.videoFee} kung video call. GCash po ang bayad.`
        : `Sige po, para hindi na kayo bumiyahe pa. ${g.chatFee} lang po ang chat konsulta kay Doc, o ${g.videoFee} kung video call. GCash po ang bayad.`,
      `Ito po ang link para makapagsimula. ${GUIDE_MARK.choose}, mga isang minuto 👇\n${g.konsultaLink}\n\nKung nalilito po kayo, reply lang po kayo dito at tutulungan ${doc ? "namin" : "ko"} kayo.`,
    ];
  }
  if (choice === "makati" && g.link) {
    const fee = g.consultFee ? ` ${g.consultFee} po ang consultation (₱800 kung senior o PWD).` : "";
    const when = g.times ? `\n\nPinakamalapit na bakante po: ${g.times}` : "";
    return [
      `Ayos po! ${doc ? "Nasa Centuria Medical Makati po ako" : "Nasa Centuria Medical Makati po si Doc"}, 2pm hanggang 9pm araw-araw.${fee}${when}`,
      `Paki-tap na lang po ito para mapili ninyo ang oras. ${GUIDE_MARK.choose} 👇\n${g.link}\n\n${doc ? "Hihintayin ko po kayo! " : ""}Kung may tanong pa po kayo, reply lang po dito.`,
    ];
  }
  return null;
}
