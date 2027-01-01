import { db } from "./db";

/** Earlier default fallback wordings: a chat still on one of these gets the new default. */
export const OLD_FALLBACK_TEXTS = [
  "Hi {first_name}! 😊 Face to face consultation po ito kay Dr. Irene Lim sa Centuria Medical Makati.\n\n💰 Consultation: ₱1,000 (Senior/PWD: ₱800)\n🎁 Vector Scan promo: ₱3,000 (dati ₱16,000)\n\n📅 Pumili po ng petsa at oras dito:\n{link}",
  // Owner's Dec 7 wording: one long text with 3 links. Owner, Dec 10: too long, nobody tapped the links.
  "Hi {first_name}! 😊 Face to face consultation po ito kay Dr. Irene Lim sa Centuria Medical Makati. Para magbook ng schedule i-click lamang ang link sa baba.\n\n💰 Consultation: ₱1,000 (Senior/PWD: ₱800)\nhttps://app.clinicamedica101.org/start/consultation\n\n🎁 Vector Scan promo: ₱3,000 (dati ₱16,000)\nhttps://app.clinicamedica101.org/start/vector-scan\n\nPara naman sa Online Consultation:\nPuwede po ang online konsulta kay Dr. Irene Lim, kahit nasa bahay lang kayo.\n💬 Chat konsulta: ₱500\n📹 Video call: ₱1,000\n💳 Bayad sa GCash\n🩺 Magsimula po dito: i-click ang link sa baba:\nhttps://app.clinicamedica101.org/konsulta",
  "Magpa-schedule na lang po ng consultation para mas mabigyan ng tamang solusyon ang inyong nararamdaman. Para sa schedule, i-click lang po ang link na ito: {link}",
];

/** Earlier default consultation offers (Dec 9, two links in one long text): a chat still on one gets the new default. */
export const OLD_VALUE_TEXTS = [
  "Magandang tanong po, {first_name}! 😊 Ang treatment plan, ilang session, at ang eksaktong gastos ay si Dr. Irene Lim mismo ang magsasabi pagkatapos niyang ma-assess ang inyong kaso, para hindi po kayo magbayad para sa hindi ninyo kailangan.\n\nUnang hakbang po ang consultation:\n✅ One-on-one kay Doc, hindi minamadali\n✅ Rerepasuhin ang inyong history, labs at gamot\n✅ Malinaw na plano at presyo bago kayo magdesisyon, walang obligasyon\n💰 Consultation: {consult_fee}\n\n🕑 Pinakamalapit na bakante: {times}\n📅 Face to face sa Makati: {link}\n💻 Online konsulta kahit nasa bahay: {konsulta_link}",
];

export const SETTING_DEFAULTS = {
  followUpDays: "3", // leads with no booking after N days go to "Needs follow-up"
  clinicName: "Clinica Medica 101 Center for Integrative Medicine",
  clinicAddress: "1101 Centuria Medical Makati, Salamanca St. corner Kalayaan Ave., Poblacion Makati", // Owner, Dec 8 2026
  clinicPhone: "0922 875 2899", // shown on the landing pages as tap-to-call; blank hides it
  // Shown on the landing pages. Online booking slots come from Settings → Schedule, not from this text.
  clinicHours: "Clinic: Lunes–Biyernes 10am–9pm, Sabado–Linggo 2pm–9pm. Consultation: 2pm–9pm araw-araw.",
  clinicHoursEn: "Clinic: Mon–Fri 10am–9pm, Sat–Sun 2pm–9pm. Consultations: 2pm–9pm daily.",
  automationEnabled: "1", // Messenger auto-replies on/off
  // AI replies for Messenger free text (needs ANTHROPIC_API_KEY). Off until the owner turns it on.
  aiRepliesEnabled: "0",
  // Owner, Dec 21 2026: the AI reads uploaded chart files (SOAP, lab results, treatment) so Doc can search what is written in them.
  // Off until the owner turns it on (patient files are sent to Anthropic).
  chartAiRead: "0",
  aiApiKeyEnc: "",
  metaCredsEnc: "", // Facebook keys entered in Settings (encrypted JSON); clinic.env values win // Anthropic API key entered in Settings (encrypted); ANTHROPIC_API_KEY on the server wins
  aiHealthInquiries: "1", // AI also answers health inquiries (no medical advice; invites to book). Owner asked for this, Nov 17 2026.
  // Owner, Dec 19 2026: ₱0.50 per AI reply was too much for the volume of inquiries. Haiku 5.5 costs about 1/40 of Opus.
  // Stays on Opus until the owner compares sample replies (Settings → Messenger → Ikumpara) and picks Haiku there,
  // because replies that sound like a real person are what build trust with leads.
  aiModel: "claude-opus-5-5",
  // Owner, Dec 19 2026: the MAKATI / ONLINE answer to the guided question gets its link reply for free, without the AI.
  // Everything a lead tells or asks still goes to the AI, so the chat keeps sounding like a person.
  aiKeywordFirst: "1",
  aiDailyLimit: "100", // max AI replies per day (cost cap); over the cap, the scripted bot hands off to staff
  aiUsage: "", // "YYYY-MM-DD:count"
  // Sent through Botcake when the AI can't answer (daily limit, no credits, error). {first_name} and {link} (booking calendar) are filled in.
  // Owner's wording (Dec 6 2026). {link} is the chat's own booking calendar (name and number prefilled).
  // Owner's own wording (Dec 7 2026): three choices, face to face consultation, Vector Scan promo and online konsulta,
  // each with its price and link.
  // Owner, Dec 10 2026: short, caring, one link (the 3-link text got no taps).
  aiFallbackText:
    "Salamat po, {first_name} 🙏 Para masagot po ito nang buo at tama para sa inyo, si Doc Irene po mismo ang magpapaliwanag sa consultation.\n\nPumili lang po ng oras dito 👇\n{link}\n\nMalayo po ba kayo? Reply lang po ng ONLINE para sa online konsulta.",
  // Owner, Dec 10 2026: guided chat when the AI gives no answer: greeting, a question about their concern,
  // 1 or 2 correct general facts ("patikim"), then Makati or online, then one link. src/lib/messenger/guide.ts
  guideEnabled: "1",
  // Owner, Dec 10 2026: "1" = every guided reply in Doc's own voice, once Doc has approved the wording; until then, her team's voice.
  guideDocGreeting: "0",
  guideDocGreetingText:
    "Hello po {first_name}, si Doc Irene po ito 🙏\n\nSalamat po sa pag-message. Alam ko pong nakakapagod at nakakatakot ang pinagdadaanan ninyo, lalo na kapag parang walang nagbabago kahit sinusunod ninyo lahat. Gusto ko po kayong matulungan nang tama, kaya may ilang tanong lang po ako.",
  guideTeamGreetingText:
    "Hello po {first_name}, salamat po sa message 🙏 Team po ito ni Doc Irene Lim.\n\nAlam po naming hindi madali ang pinagdadaanan ninyo, lalo na kapag parang walang nagbabago kahit sinusunod ninyo lahat. Nandito po kami para tumulong.",
  // Owner, Dec 7 2026: the Botcake reply when a lead asks about online konsulta. {first_name}, {chat_fee}, {video_fee}
  // (from Settings → Online konsulta) and {link} (short link to the konsulta form, name and number prefilled) are filled in.
  onlineReplyText:
    "Hi {first_name}! 😊 Puwede po ang online konsulta kay Dr. Irene Lim, kahit nasa bahay lang kayo.\n\n💬 Chat konsulta: {chat_fee}\n📹 Video call: {video_fee}\n💳 Bayad sa GCash\n\n3 hakbang lang: ikuwento ang nararamdaman, magbayad, at si Doc mismo ang sasagot at magbibigay ng e-reseta kung kailangan.\n\n🩺 Magsimula po dito:\n{link}",
  // Owner, Dec 9 2026: when a lead asks about treatment price, sessions or confinement, don't quote treatment prices before
  // Doc has shown the value. The clear offer is the consultation. Sent when the AI can't answer such a question.
  // {first_name}, {consult_fee}, {times} (soonest open times), {link} (face to face booking), {konsulta_link} (online).
  valueReplyText:
    "Magandang tanong po, {first_name} 😊 Ang plano, ilang session, at ang eksaktong gastos ay si Doc Irene mismo ang magsasabi pagkatapos niyang makita ang kaso ninyo, para hindi po kayo magbayad para sa hindi ninyo kailangan. Unang hakbang po ang consultation ({consult_fee}), walang obligasyon.\n\n🕑 Bakante po: {times}\n👇 Pumili po ng oras dito:\n{link}\n\nMalayo po ba kayo? Reply lang po ng ONLINE para sa online konsulta.",
  // The same offer, shorter, when the full one was already sent in the chat.
  valueReplyShortText:
    "Si Doc po mismo ang magbibigay ng eksaktong plano at presyo sa consultation ({consult_fee}), ayon sa inyong kaso. 😊\n\n🕑 Bakante pa po: {times}\n📅 Face to face: {link}\n💻 Online: {konsulta_link}",
  // Automatic follow-up to leads who chatted but didn't book (Owner, Dec 9 2026).
  // 1st: inside Messenger's 24-hour window (~20 hours after their last message). 2nd: day 3, by SMS or email only,
  // because Messenger doesn't allow promotional messages after 24 hours.
  leadNudgesEnabled: "1",
  leadNudge1Text:
    "Hi {first_name}! 😊 Follow up lang po mula sa Clinica Medica 101. May bakante pa po si Dr. Irene Lim: {times}. Sa consultation po, si Doc mismo ang titingin sa inyong kaso at magbibigay ng malinaw na plano at presyo, walang obligasyon.\n📅 Pumili po ng oras dito: {link}",
  leadNudge2Text:
    "Hi {first_name}! Ito po ang Clinica Medica 101, salamat po sa pag-message sa amin. Kung handa na po kayo, puwede pa rin pong mag-book ng consultation kay Dr. Irene Lim ({consult_fee}). Si Doc mismo ang titingin sa inyong kaso at magpapaliwanag ng plano. Pumili po ng oras: {link}",
  aiLastError: "", // JSON {at, reason}: why the last AI call gave no answer (no patient text)
  // Botcake (the Page's current chatbot) asks /api/webhooks/botcake for AI answers until Meta approves the app. Blank = off.
  botcakeKeyEnc: "", // encrypted access key in the Botcake link
  botcakeLastCall: "", // JSON {at, result}: the last call from Botcake, shown in Settings for troubleshooting (no message text)
  // Online konsulta with the doctor's AI assistant (/konsulta). Off until the doctor's consent is confirmed and she turns it on.
  consultEnabled: "0",
  consultDoctorName: "", // blank = the doctor name of the landing pages
  consultLicenseNo: "", // PRC license number, printed on the e-reseta
  consultPtrNo: "", // PTR number, printed on the e-reseta
  // Owner, Dec 16 2026: Doc's scanned signature (transparent PNG), printed above her name on every online konsulta e-reseta.
  consultSignatureKey: "", // encrypted upload (storage key); blank = no signature, just the line
  consultS2No: "", // S2 license (optional); dangerous drugs are never prescribed through online konsulta
  consultFeeNote: "", // e.g. "Libre muna ang online konsulta" (shown to patients and known to the AI)
  consultMeetLink: "", // the doctor's own Google Meet link for konsulta video calls
  consultZoomLink: "", // the doctor's own Zoom link for konsulta video calls
  // Owner, Dec 6 2026: video calls in Messenger (from the clinic's Facebook Page) by default. Doc can still pick Zoom, Meet or Jitsi
  // per konsulta, and patients with no Messenger chat fall back to those. MESSENGER | MEET | ZOOM | JITSI
  consultVideoDefault: "MESSENGER",
  // Owner, Nov 30 2026: live konsulta (video call) goes in an open slot of the clinic schedule, never on top of a face-to-face patient.
  consultVideoMin: "30", // length of one video call slot, in minutes
  // Chat-only konsulta: Doc replies (with the e-reseta) within this many clinic hours (Settings → Schedule) after the payment is confirmed.
  consultReplyHours: "7",
  // Owner, Dec 6 2026: chat konsulta is open 24 hours. CLINIC = count the reply time in clinic hours only; ALL = plain hours, day and night.
  consultReplyClock: "CLINIC",
  // GCash payment for online konsulta (Owner, Nov 28 2026): ₱500 chat konsulta, ₱1,000 with a video call with Doc. 0 = free.
  consultFeeChatPhp: "500",
  consultFeeVideoPhp: "1000", // total with a video call; the patient pays the difference when Doc schedules one
  consultGcashName: "", // account name shown to the patient, e.g. "Clinica Medica 101 / I. L."
  consultGcashNumber: "", // GCash mobile number shown to the patient
  consultGcashQrKey: "", // encrypted upload of the clinic's GCash QR image (storage key)
  consultGcashQrMime: "",
  consultPayFirst: "1", // Owner, Nov 29 2026: free AI chat first, then GCash; Doc reviews only after the payment is confirmed. "0" = Doc can reply unpaid, flagged
  consultInMessenger: "1", // Owner, Dec 18 2026: the online konsulta happens in the Messenger chat (chat or video, GCash first). "0" = send the /konsulta link instead
  consultDailyLimit: "300", // max AI calls per day for online konsulta (cost cap)
  consultUsage: "", // "YYYY-MM-DD:count"
  lastConsultNotifyAt: "",
  // Last webhook deliveries from Meta, for the setup status in Settings → Messenger (ISO times).
  // Comment-to-Messenger: a private Messenger reply to people who comment on Page posts and ads. Off until turned on.
  smtpConfigEnc: "",
  brevoConfigEnc: "", // Brevo email API (encrypted JSON: apiKey, from, fromName); used when the server can't reach SMTP ports // clinic mailbox for outgoing email (encrypted JSON: host, port, user, password)
  commentRepliesEnabled: "0",
  commentPrivateText:
    "Hi {name}! Salamat po sa comment ninyo. 😊 Ano po ang gusto ninyong malaman? Puwede po kayong magtanong dito tungkol sa Vector Scan, presyo o schedule, at tutulungan namin kayong mag-book.",
  commentPublicText: "Salamat po! Na-message na po namin kayo sa Messenger. 😊", // blank = no public reply
  messengerLastOkAt: "",
  messengerLastBadSigAt: "",
  remindersEnabled: "1",
  smsEnabled: "1", // owner approved SMS; only sends once SEMAPHORE_API_KEY is set
  utilityTemplateName: "", // approved Messenger UTILITY template for reminders outside 24h
  utilityTemplateLanguage: "en_US",
  autoNoShowHours: "3", // hours after the appointment ends before it is auto-marked No-show
  lastDoctorNotifyAt: "",
  // Phase 4: follow-up and billing
  recallEnabled: "1", // automatic follow-up / missed-session reminders
  recallRepeatDays: "7", // days between reminders for an overdue follow-up
  recallMaxCount: "3", // stop after this many reminders for one follow-up
  stalledPlanDays: "14", // started plan with no session for N days = missed session
  recallInactiveDays: "90", // recall list: no visit for N days
  feedbackEnabled: "1",
  feedbackEveryDays: "30", // ask the same patient for feedback at most once every N days
  receiptHeader: "", // e.g. registered name, TIN, address for the acknowledgement receipt
  // Phase 5: Monday summary email
  weeklyEmailEnabled: "1",
  weeklyEmailTo: "", // blank = the connected Google account / owner email
  lastWeeklyEmailWeek: "", // Monday of the last week already emailed
  // Phase 6: retention policy (records past these ages are listed for review, never deleted automatically)
  retentionPatientYears: "10", // after the last visit
  retentionLeadMonths: "24", // inquiries that never became patients, after last contact
  // Sales funnel: public landing page at /start (placeholder text; the owner edits it in Settings → Landing page)
  landingEnabled: "1",
  landingHeadline: "Matagal na bang may iniinda? Hanapin natin ang ugat, hindi lang ang sintomas.",
  landingSubheadline:
    "Integrative medicine consultation sa Centuria Medical Makati. Isang doktor na makikinig sa buong kwento ninyo at gagawa ng plano para sa inyo.",
  landingOffer: "PROMO: Vector Scan ₱3,000 na lang (dati ₱16,000), dagdag sa consultation fee.", // highlighted banner in the hero; blank hides it
  // Featured service/promo section; blank name hides it. Prices are whole pesos.
  landingPromoName: "Vector Scan",
  landingPromoOldPrice: "16000",
  landingPromoPrice: "3000",
  landingPromoDesc:
    "Isang non-invasive na scan na bahagi ng integrative assessment ni Dr. Lim. Tumutulong itong makita ang mas buong larawan ng inyong kalusugan, para mas tugma sa inyo ang plano. Hiwalay ang consultation fee.",
  landingBenefits:
    "Mahabang consultation, hindi minamadali\nPlano na swak sa inyong kondisyon at budget\nMay follow-up para masubaybayan ang progress ninyo\nNasa Makati, malapit sa Kalayaan Ave",
  landingFaq:
    "Magkano ang consultation? | ₱1,000 ang initial consultation at follow-up. ₱800 para sa Senior Citizens at PWD (dalhin lang ang ID). Sasabihin din namin bago kayo mag-book, walang sorpresa.\nKailangan ba ng referral? | Hindi po. Pwede kayong mag-inquire at mag-book nang direkta.\nPaano kung may iniinom na akong gamot? | Dalhin po ang listahan ng gamot ninyo. Hindi namin kayo pahihintuin nang walang usapan.",
  landingCta: "Mag-book ng consultation ngayon",
  landingDoctorName: "Dr. Irene Lim",
  landingDoctorTitle: "Doctor, Clinica Medica 101 Center for Integrative Medicine",
  landingDoctorBio:
    "Si Dr. Irene Lim ang personal na humaharap sa bawat consultation. Pinakikinggan niya ang buong kwento ninyo, tinitingnan ang inyong lab results at mga gamot, at ipinapaliwanag nang malinaw ang plano bago kayo magsimula.",
  landingFeeNote: "Senior Citizens at PWD: ₱800 sa initial consultation at follow-up. Dalhin lang ang inyong Senior o PWD ID.",
  // English versions for the /en funnel pages
  landingDoctorBioEn:
    "Dr. Irene Lim personally sees every patient. She listens to your whole story, reviews your lab results and medicines, and explains the plan clearly before you start.",
  landingPromoDescEn:
    "A non-invasive scan that is part of Dr. Lim's integrative assessment. It helps build a fuller picture of your health so your plan fits you better. The consultation fee is separate.",
  landingFeeNoteEn: "Senior Citizens and PWDs: ₱800 for the initial consultation and follow-ups. Just bring your Senior or PWD ID.",
  landingShowFees: "1", // list active consultation types and fees
  landingShowTestimonials: "1", // feedback with testimonial consent, 4–5 stars, not hidden
  lastWebLeadNotifyAt: "",
  // Public clinic website at /clinic (English) and /clinic/tl (Taglish). Edited in Settings → Website.
  // Services: one per line, "Name | Description | link" (link: consultation, vector-scan or start).
  siteEnabled: "1",
  siteHeadline: "Integrative medicine sa Makati: hinahanap ang ugat, hindi lang ang sintomas",
  siteHeadlineEn: "Integrative medicine in Makati: looking for the root, not just the symptoms",
  siteIntro:
    "Ang Clinica Medica 101 Center for Integrative Medicine ay clinic sa Centuria Medical Makati. Pinakikinggan namin ang buong kwento ninyo at gumagawa ng planong tugma sa inyo.",
  siteIntroEn:
    "Clinica Medica 101 Center for Integrative Medicine is a clinic at Centuria Medical Makati. We listen to your whole story and build a plan that fits you.",
  siteServices: [
    "Integrative Medicine Consultation | Mahabang one-on-one na consultation sa doktor. Pinakikinggan ang buong kwento ninyo, tinitingnan ang lab results at mga gamot, at hinahanap ang mga posibleng ugat ng inyong iniinda. | consultation",
    "Vector Scan | Non-invasive na scan na bahagi ng integrative assessment. Tumutulong itong makita ang mas buong larawan ng inyong kalusugan. Hiwalay ang consultation fee. | vector-scan",
    "Personalized Treatment Plan | Plano na ginawa para sa inyo, gamit ang mga complementary na treatment na pinili ayon sa inyong kondisyon at budget. Malinaw ang bilang ng sessions at fees bago magsimula. | consultation",
    "Follow-up at Progress Monitoring | Regular na follow-up para masubaybayan ang inyong progress at maayos ang plano kung kailangan. | consultation",
    "Prevention at Wellness | Para sa mga gustong mapanatiling maayos ang kalusugan at mas maintindihan ang sariling katawan, kahit walang iniindang sakit. | consultation",
  ].join("\n"),
  siteServicesEn: [
    "Integrative Medicine Consultation | An unhurried one-on-one consultation with the doctor. We listen to your whole story, review your lab results and medicines, and look for the possible root causes of what you feel. | consultation",
    "Vector Scan | A non-invasive scan that is part of the integrative assessment. It helps build a fuller picture of your health. The consultation fee is separate. | vector-scan",
    "Personalized Treatment Plan | A plan made for you, using complementary treatments chosen for your condition and budget. The number of sessions and the fees are clear before you start. | consultation",
    "Follow-up and Progress Monitoring | Regular follow-ups to track your progress and adjust the plan when needed. | consultation",
    "Prevention and Wellness | For people who want to stay healthy and understand their own body better, even without a current illness. | consultation",
  ].join("\n"),
  // Treatments: the clinic's therapies, one per line, "Name | Description | optional how-it-works points separated by ;". Shown under Services; every one starts with a consultation.
  siteTreatments: [
    "UBI + Ozone Therapy | Ultraviolet blood irradiation na may kasamang ozone. Tumutulong sa immune system, sa daloy ng dugo at oxygen sa katawan, at sa pag-manage ng pamamaga (inflammation). | Kumukuha ng kaunting dugo, inilalantad ito sa ultraviolet (UV) light, at ibinabalik sa katawan ; Ginamit ito nang malawakan noong 1940s hanggang 1950s bago dumami ang antibiotics. Inaalok pa rin ito ngayon ng ilang integrative at European clinics, pero pinag-uusapan pa rin ito sa mainstream na Western medicine ; Pinaniniwalaang kaya ng UV light na i-inactivate ang bacteria at virus sa dugong dinadaanan nito ; Maaaring palakasin nito ang trabaho ng white blood cells (gaya ng neutrophils at dendritic cells) at balansehin ang immune response at cytokines ; Ang kontroladong oxidation ng dugo ay maaaring makaapekto sa immune signaling at sa oxygen ng tissues ; Ang ozone ay dagdag na tulong para sa circulation at oxygen delivery",
    "ILIB (Tricolor Laser) | Intravascular laser irradiation of blood gamit ang red, green at blue na laser. Ang red ay para sa cellular energy at circulation, ang green para sa balanseng immune response, at ang blue ay may antimicrobial at antioxidant na epekto.",
    "High-Dose Vitamin C IV Drip | Vitamin C na binibigay sa IV para buo ang absorption, sa dose na mas mataas kaysa sa tablet. Malakas na antioxidant na tumutulong sa immunity, collagen, paghilom ng tissue at energy.",
    "Alkaline IV Drip | IV drip na tumutulong sa hydration at sa natural na acid-base balance ng katawan. Madalas itong isinasabay sa ibang IV therapy.",
    "PRP Therapy | Platelet-rich plasma na galing sa sarili ninyong dugo. Ang growth factors nito ay tumutulong sa paghilom ng tissue, skin rejuvenation, pagtubo ng buhok, at recovery sa injury ng joints, tendons at muscles.",
    "Liver Support Protocol | Tumutulong sa detoxification ng atay, pinoprotektahan ang liver cells laban sa oxidative stress, at sumusuporta sa mga problema sa atay gaya ng fatty liver, kasabay ng tamang diet at lifestyle.",
    "Kidney Support Protocol | Tumutulong sa filtration at detoxification ng kidneys, pinoprotektahan ang kidney cells laban sa oxidative stress at pamamaga, at pinapaganda ang daloy ng dugo sa kidneys. Para sa maagang kidney stress, gaya ng dahil sa diabetes o high blood.",
    "Thrombo Clear Therapy | Tumutulong sa malusog na ugat (blood vessels) at maayos na circulation sa pagbawas ng oxidative stress at pamamaga sa arteries. Kasama ito sa plano, pero hindi kapalit ng emergency na gamutan para sa blood clot.",
    "Collagen Therapy | Para sa elasticity at hydration ng balat, mas matibay na buhok at kuko, kalusugan ng joints at buto, at paghilom ng tissue.",
    "Amino Acid Therapy | Ang amino acids ang building blocks ng protein. Tumutulong sa muscle repair, energy, recovery pagkatapos ng sakit o operasyon, at sa pangkalahatang nutrisyon.",
    "Rife Frequency Therapy | Non-invasive at walang gamot na frequency therapy na pinipili ng ilang pasyente bilang complementary na opsyon para sa wellness at ginhawa.",
  ].join("\n"),
  siteTreatmentsEn: [
    "UBI + Ozone Therapy | Ultraviolet blood irradiation combined with ozone. It supports the immune system, circulation and oxygen delivery, and helps the body manage inflammation. | A small amount of your blood is drawn, exposed to ultraviolet (UV) light, and returned to your body ; It was widely used in the 1940s to 1950s, before antibiotics became common. Some integrative and European clinics still offer it today, while mainstream Western medicine still debates it ; UV light is thought to inactivate bacteria and viruses in the treated blood ; It may boost the activity of white blood cells (such as neutrophils and dendritic cells) and help balance immune responses and cytokines ; Controlled oxidation of the blood may influence immune signaling and tissue oxygenation ; Ozone adds support for circulation and oxygen delivery",
    "ILIB (Tricolor Laser) | Intravascular laser irradiation of blood using red, green and blue lasers. Red supports cellular energy and circulation, green supports a balanced immune response, and blue has antimicrobial and antioxidant effects.",
    "High-Dose Vitamin C IV Drip | Vitamin C given by IV for full absorption, at doses much higher than tablets. A strong antioxidant that supports immunity, collagen production, tissue repair and energy.",
    "Alkaline IV Drip | An IV drip that supports hydration and the body's natural acid-base balance. It is often given alongside other IV therapies.",
    "PRP Therapy | Platelet-rich plasma prepared from your own blood. Its growth factors support tissue healing, skin rejuvenation, hair growth, and recovery from joint, tendon and muscle injuries.",
    "Liver Support Protocol | Supports the liver's detoxification, protects liver cells from oxidative stress, and helps with liver concerns such as fatty liver, together with proper diet and lifestyle.",
    "Kidney Support Protocol | Supports kidney filtration and detoxification, protects kidney cells from oxidative stress and inflammation, and improves blood flow in the kidneys. For early kidney stress, such as from diabetes or high blood pressure.",
    "Thrombo Clear Therapy | Supports healthy blood vessels and smooth circulation by reducing oxidative stress and inflammation in the arteries. It complements, and does not replace, emergency treatment for blood clots.",
    "Collagen Therapy | Supports skin elasticity and hydration, stronger hair and nails, joint and bone health, and tissue repair.",
    "Amino Acid Therapy | Amino acids are the building blocks of protein. Supports muscle repair, energy, recovery after illness or surgery, and overall nutrition.",
    "Rife Frequency Therapy | A non-invasive, drug-free frequency therapy that some patients choose as a complementary option for wellness and comfort.",
  ].join("\n"),
} as const;

export type SettingKey = keyof typeof SETTING_DEFAULTS;

export async function getSetting(key: SettingKey): Promise<string> {
  const row = await db.setting.findUnique({ where: { key } });
  return row?.value ?? SETTING_DEFAULTS[key];
}

export async function getNumberSetting(key: SettingKey): Promise<number> {
  const n = Number(await getSetting(key));
  return Number.isFinite(n) ? n : Number(SETTING_DEFAULTS[key]);
}

export async function setSetting(key: SettingKey, value: string) {
  await db.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
}
