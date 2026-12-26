# SOP 9: Online konsulta (Doctor / Owner)

Ang pasyente ay kakausapin ng **AI assistant ni Doc** sa `/konsulta`. Ang AI ay nagtatanong lang ng history. Si Doc
Sa chat, walang "AI" na label: "Konsulta kay Doc" at "mga tanong ni Doc" ang nakikita ng pasyente, at si Doc ang nagdedesisyon. Hindi ito nagpapanggap na si Doc o tao: nasa consent checkbox na automated ang chat, at kapag tinanong ng pasyente kung tao o bot ito, tapat itong sasagot.
mismo ang nagbibigay ng assessment at reseta, at walang makikita ang pasyente hangga't hindi niya ina-approve.

## Bago buksan (Owner, isang beses)

1. Kunin ang **pahintulot ni Doc** na gamitin ang pangalan at estilo niya.
2. **More → Online konsulta settings:** ilagay ang PRC license no. at PTR, fee note, at i-check ang consent ni Doc.
3. **Konsulta → Turuan si Doc AI:** i-paste ang 5 hanggang 10 sample na sagot ni Doc (tanggalin ang pangalan ng pasyente),
   ang mga tanong na lagi niyang tinatanong, kung paano siya mag-diagnose (**Diagnosis ni Doc**), at ang general advice niya. Pindutin ang **Tandaan** sa tama.
   Ang "Diagnosis ni Doc" ay ginagamit ng AI para pumili ng tamang tanong at para sa summary at draft na para kay Doc lang. Hindi ito sinasabi ng AI sa pasyente; si Doc pa rin ang nag-a-approve bago may makarating sa pasyente.
4. Subukan: "Paano mo sasagutin ang ..." sa Turuan si Doc AI, at isang test konsulta sa sariling phone.
5. I-check ang **Bukas ang online konsulta** at Save.

## Araw-araw (Doctor)

1. Buksan ang **Konsulta → Para kay Doc** (may email din kapag may bago; walang pangalan ng pasyente sa email).
2. Basahin ang buong usapan at files. Ang AI summary at "possible assessments" ay **suggestion lang**: i-verify.
3. Kulang? **Itanong sa pasyente**. Babalik ito sa listahan kapag sumagot na siya.
4. I-edit ang draft na mensahe, idagdag ang **e-Reseta** kung kailangan (generic name muna), at **Approve & ipadala**.
5. Kung kailangan ng physical exam, sabihin sa mensahe at i-book sa clinic. Bawal ang dangerous drugs (S2) online.
6. **Video call** (pangalawang opsyon lang, para sa pasyenteng malayo; mas mainam pa rin ang physical exam): sa page ng pasyente, pumili ng petsa, oras at **Google Meet**, **Zoom**, **Jitsi** (bagong pribadong room kada tawag) o ibang link, tapos **Mag-schedule**. Makikita ng pasyente ang oras at ang "Sumali sa video call" sa konsulta page niya, at aabisuhan siya. Ilagay minsan ang Meet at Zoom link ni Doc sa **More → Online konsulta settings**; gumamit ng may waiting room o "Ask to join". Pagkatapos ng tawag, isulat pa rin ang sagot at e-Reseta dito.
   - **Messenger video call** (default mula Dec 6, 2026): para sa pasyenteng may Messenger chat sa Page. Hindi kailangan ng link: sasabihan ang pasyente na tatawagan siya ni Doc mula sa Facebook Page sa oras ng call, na pindutin ang **Allow** kapag may call request, at puwede rin siyang tumawag sa Page (kasama ang m.me link ng Page kung nakalagay ang Page username sa Messenger settings). Sa oras ng call, buksan ang chat ng pasyente bilang Page (Meta Business Suite o Facebook Page app) at pindutin ang video call; kung hindi pa siya pumapayag tumanggap ng tawag, magpadala muna ng call request. Kailangang naka-on ang **Receive and make calls** sa Page settings. Sa pasyenteng walang Messenger (hal. galing sa website), Zoom, Meet o Jitsi ang gamitin. Mapapalitan ang default sa **More → Online konsulta settings → Karaniwang gamit sa video call**.
7. Kung binago ninyo ang draft: **Turuan ang AI mula sa edit ko** para mas gumaya ito sa estilo ninyo.

## Pagkatapos ipadala ng pasyente

- Bago ipadala, pipili ang pasyente: **Chat lang** o **May video call kay Doc** (kasama na sa babayaran ang dagdag para sa video). Kapag video, may "📹 Gusto ng video call" sa listahan: mag-alok ng mga oras sa page ng pasyente.
- Puwede pang **magdagdag ng nakalimutan** ang pasyente (text o picture/PDF), diretso kay Doc at hindi sa AI, hanggang **isara ni Doc** ang konsulta. Naka-highlight na "Dagdag" ito sa usapan; hindi ito kasama sa AI summary.
- Kapag may dagdag pagkatapos ninyong sumagot, lalabas ito sa tab na **May dagdag ang pasyente** (at sa badge ng Konsulta). Sagutin sa **Mensahe sa pasyente**, o pindutin ang **Nabasa ko na**.
- Kapag tapos na: **Isara ang konsulta**. Makikita pa rin ng pasyente ang sagot at e-reseta, pero hindi na siya makakapagdagdag.

## Emergency

- Kapag may red flag (hirap huminga, chest pain, nahimatay, iniisip saktan ang sarili, atbp.), humihinto ang AI at
  sinasabihan ang pasyente na pumunta sa ER / tumawag sa 911. May email agad kay Doc.
- Tingnan ang **Konsulta → Emergency**. Tawagan ang pasyente kung kailangan, saka **Isara** na may dahilan.

## Privacy

- Naka-encrypt ang chat, summary, reseta at files. Naka-audit log ang bawat bukas.
- Kasama ang konsulta sa **Privacy requests** (export at erase) ng lead o patient (SOP 8).
- Bubukas lang ang link ng pasyente sa phone na ginamit niya, o kapag na-type niya ang parehong mobile number.

## CM Konsulta sa home screen (para sa pasyente)

- Puwedeng ilagay ng pasyente ang online konsulta sa home screen ng phone o laptop: **CM Konsulta**, may logo ng clinic.
  Bubukas ito diretso sa `/konsulta`, hiwalay sa staff system (CM 101).
- Pagbukas ng link, may **Ilagay sa home screen** card: isang pindot sa Android at laptop (Chrome/Edge), at steps para sa
  iPhone (Safari → Share → Add to Home Screen).
- **More → Online konsulta settings → Ipamigay sa pasyente:** nandoon ang link, QR code (i-download para sa poster o
  reception), at message na puwedeng i-copy sa Messenger o text.
- Sa loob ng app, makikita ng pasyente ang **Ang inyong mga konsulta** para balikan ang sagot at e-reseta ni Doc.

## Bayad sa GCash

- **Presyo (default):** ₱500 para sa chat konsulta, ₱1,000 kapag may video call kay Doc. Kapag nag-schedule si Doc ng video
  call, sisingilin ang pasyente ng diperensya (₱500). Palitan sa **More → Online konsulta settings → Bayad sa GCash** (0 = libre).
- **Isang beses:** ilagay ang GCash number at pangalan, at i-upload ang QR (GCash app → QR → Save/screenshot).
- Makikita ng pasyente ang amount at QR sa konsulta page niya. Pagkabayad, ita-type niya ang **reference no.** at puwedeng
  mag-attach ng screenshot.
- **Front desk / Doc:** buksan ang **Billing → Konsulta GCash**. Hanapin sa GCash app ng clinic ang reference no. at amount:
  - Tugma: **Pumasok sa GCash, i-confirm**. Kung may patient record ang pasyente, papasok din ito sa Billing na may acknowledgement receipt.
  - Hindi makita o kulang: isulat ang dahilan at pindutin ang **Hindi makita**. Makikita ito ng pasyente at puwede siyang magpadala ulit.
  - Libre (hal. follow-up o kakilala): **Gawing libre** (Doc o Owner lang).
- **Proseso (default):** libre ang chat sa AI (dito rin nahuhuli ang emergency) → pagpindot ng "Ipadala kay Doc", magbabayad
  ang pasyente sa GCash → kapag na-confirm na ng staff ang bayad, saka lang ito lalabas sa **Konsulta → Para kay Doc** at
  saka lang ie-email si Doc. Ang hindi pa bayad ay nasa **Konsulta → Hinihintay ang bayad**, para hindi masayang ang oras ni Doc.
- Puwedeng i-off ang **Bayad muna bago basahin ni Doc** sa settings: lahat ng naipadala ay diretso sa Para kay Doc, at may
  paalala lang kung hindi pa bayad.
- Hindi kailanman hinihingan ng bayad ang **emergency**: ang mahalaga ay makapunta siya sa ER.

## Oras ng video call at ng sagot ni Doc

- **Video call (live na usap kay Doc), dapat payag silang dalawa:** mag-aalok si Doc ng hanggang 3 **bakanteng oras** mula sa clinic schedule (Settings → Schedule). Wala nang oras na may face-to-face na pasyente, Google Calendar event, o ibang video call. Naka-hold ang mga inalok na oras sa Calendar habang naghihintay. Ite-text ang pasyente para pumili sa konsulta page niya, o sabihin kung kailan siya puwede (ie-email si Doc para mag-alok ulit). Kapag pumili ang pasyente, saka lang ito mabo-book sa Calendar, hihingin ang video call fee, ite-text ang petsa at oras, at may paalala mga 1 oras bago ang call. Kapag na-cancel, sinasabihan din ang pasyente.
- **Chat lang (walang live na usap):** sasagot si Doc, kasama ang e-reseta kung kailangan, sa loob ng **N oras ng clinic** (Settings → Online konsulta → Oras ng sagot, default 7) mula sa pag-confirm ng bayad, o mula sa pagtatapos ng video call. Nakikita ng pasyente ang eksaktong petsa at oras sa konsulta page, at ite-text siya kapag na-confirm ang bayad. Sa "Online konsulta" queue, may ⏰ badge ang bawat konsulta, pula kapag lampas na.

## Online konsulta sa Messenger (mula Dec 18, 2026)

Naka-on bilang default: **More → Online konsulta settings → Sa Messenger mismo ang online konsulta**. Kapag naka-off, ang /konsulta link ang ipapadala gaya ng dati.

1. Kapag nag-reply ang pasyente ng **ONLINE** (o nagtanong ng online, video call, malayo, atbp.), sa chat na siya pipili: **CHAT** (₱500) o **VIDEO** (₱1,000).
2. **VIDEO:** ipapakita ang hanggang 4 na bakanteng oras ni Doc (Settings → Schedule). Ire-reply ng pasyente ang numero; naka-hold agad ito sa Calendar. Kapag **IBA**, si Doc ang mag-aalok ng oras.
3. Hihingin ang buong pangalan at mobile (kung wala pa), ang maikling kuwento, at ang pahintulot sa Privacy Notice (**OO**).
4. **Bayad muna:** ipapadala ang GCash number, pangalan at QR. Hangga't walang screenshot o reference no., paalala sa bayad lang ang sagot ng chat.
5. Pagka-send ng proof, makikita ito sa **Billing → Konsulta GCash** gaya ng dati. I-confirm o "Hindi makita".
6. Lahat ng i-send ng pasyente pagkatapos ay diretso sa **Konsulta** ni Doc (bilang "Dagdag"). Ang "ok po" at "salamat" ay hindi na nagfa-flag kay Doc.
7. Ang tanong ni Doc, ang kumpirmasyon ng bayad, at ang **Sagot ni Doc** (kasama ang e-reseta link) ay lalabas sa chat ng pasyente.
   - **Habang Botcake pa ang sumasagot sa Page:** hindi kayang mag-send ng app nang kusa sa Messenger. Lalabas ang mga ito sa susunod na message ng pasyente, at may text/email sa pasyente na nagsasabing "mag-reply lang po ng OK sa chat namin" para mabasa.
   - **Kapag aprubado na ang Meta app:** kusa na itong ipapadala sa Messenger (sa loob ng 24 oras mula sa huling message ng pasyente).
8. Video call: sa oras na napili, tawagan ang pasyente mula sa Page (gaya ng **Messenger video call** sa itaas).
9. Puwedeng mag-send ang pasyente ng **huwag na** bago magbayad para itigil. Kapag isinara ni Doc ang konsulta, babalik sa karaniwang sagot ang chat.
