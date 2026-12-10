# 10. Ad leads → consultation

Patakaran ng Owner (Dec 9 2026): **hindi kami nagbibigay ng presyo ng treatment sa chat.** Si Doc lang ang makakapagpakita
ng value ng treatment, pagkatapos niyang ma-assess ang pasyente. Ang malinaw na alok sa chat ay ang **consultation**:
ano ang kasama, magkano, at kailan puwede.

## Ano ang ginagawa ng bot (kusa)

- **Nagtanong ng presyo, ilang session, gaano katagal, o kung kailangang ma-confine:** sasabihin ng bot na si Doc ang
  magsasabi ng plano at eksaktong presyo pagkatapos ng assessment, ibibigay ang alok na consultation (kasama, fee,
  walang obligasyon), ang pinakamalapit na bakanteng oras, at ang link para sa face to face at online konsulta.
- **Gusto ng libreng konsulta sa chat:** tutulong ang bot nang libre sa general na impormasyon at puwedeng magtanong ng
  isang maikling tanong, pero hindi mag-a-assess. Ituturo sa consultation. Walang libreng tawag o chat kay Doc.
- **Bot lang ang sumasagot** hanggang mag-book. Sa tao lang ipapasa kapag emergency, reklamo o refund, tanong tungkol sa
  records ng dating pasyente, o kapag humingi ng tao.
- **Habang naghihintay ng sagot ni Doc**, hindi na puro "Noted po" ang sagot: may kasamang link para pumili ng oras o
  para sa online konsulta.

Mababago ang mga sagot sa **Settings → Messenger → Pag-convert ng leads sa consultation**.

## Automatic follow-up sa hindi nag-book

| Kailan | Paano | Bakit ganito |
| --- | --- | --- |
| Mga 20 oras pagkatapos ng huling message | Messenger | Sa loob lang ng 24 oras puwedeng mag-message ang Page |
| Day 3 | SMS o email (kung may number o email) | Bawal na sa Messenger lampas 24 oras |

Hindi pinapadalhan ang naka-book na, may online konsulta na, o chat na hawak ng staff. Isang beses lang bawat hakbang.
Ang lampas 6 na araw ay nasa **Leads → Needs follow-up** para sa staff.

## Habang Botcake pa ang sumasagot sa Page

Hindi pa makakapag-send ang app sa mga chat na galing sa Botcake hanggang ma-approve ng Meta ang app. Kaya i-set up
muna ang **1st follow-up sa Botcake** mismo:

1. Sa Botcake: **Sequence** (o "Follow up") → bagong sequence para sa mga nag-message pero hindi nag-book.
2. Delay: **20 hours** pagkatapos ng huling message ng pasyente (dapat bago mag-24 hours).
3. Message (kopyahin):
   > Hi! 😊 Follow up lang po mula sa Clinica Medica 101. May bakante pa po si Dr. Irene Lim ngayong linggo. Sa
   > consultation po, si Doc mismo ang titingin sa inyong kaso at magbibigay ng malinaw na plano at presyo, walang
   > obligasyon. Para pumili ng oras: https://app.clinicamedica101.org/start/consultation
4. Itigil ang sequence kapag nag-book na (tag o "unsubscribe from sequence" sa booking block, kung meron).

## Lingguhang tingin (Owner)

Sa **Dashboard**, tingnan ang funnel ng campaign: ilan ang nag-message, ilan ang nag-book, ilan ang dumating.
Kung marami ang nag-message pero kaunti ang nag-book, basahin ang 5 chat sa **Inbox** at tingnan kung saan sila tumigil.

## Guided chat (Dec 10, 2026)

Ang mga ad lead ay hindi nagki-click ng link. Sa mga totoong chat, personal ang kuwento ng pasyente, pero isang mahabang text na may 2 hanggang 3 link ang natanggap nila. Kapag walang sagot ang AI, ganito na ngayon ang takbo ng bot sa Botcake chats:

1. **Bati at tanong.** Babatiin ang pasyente ng team ni Doc, o ni Doc mismo kapag aprubado na niya ang wording. Pagkatapos, itatanong ang "Ano po ang pangunahing concern ninyo, at gaano na po ito katagal?" Walang link sa step na ito.
2. **Patikim.** Pagsagot ng pasyente, magbibigay ang bot ng 1 o 2 tamang general na impormasyon ayon sa sakit (CKD o dialysis, creatinine, BP, diabetes, fatty liver, puso, stroke). Sasabihin din na si Doc ang magpapaliwanag ng plano at presyo. Pagkatapos, itatanong kung Makati o online: "Reply lang po ng MAKATI o ONLINE." Wala pa ring link.
3. **Isang link.** Kapag MAKATI ang sagot, ipapadala ang pinakamalapit na bakanteng oras at ang booking link. Kapag ONLINE, ipapadala ang presyo ng chat o video konsulta at ang konsulta link.
4. Pagkatapos nito, babalik sa dating maikling mga sagot. Isang link lang ang ipapadala bawat reply.

Hindi magbibigay ang bot ng diagnosis o gamot, at hindi ito mangangako ng paggaling. Kapag emergency ang message, laktawan ang guided chat.

Ang mga setting ay nasa **Settings → Messenger → Pag-convert ng leads sa consultation**:
- I-on o i-off ang guided chat.
- Ang wording ng bati ng team at ang bati ni Doc.
- Ang check na "Aprubado ni Doc". Lagyan lang ito ng check kapag okay na kay Doc ang wording ng bati niya.

Paalala: ang Botcake keyword flows (CKD, diabetes, at iba pa) ay sumasagot bago pa makarating ang message sa app. Kaya dapat pareho rin ang tono nila: maikli, may malasakit, may isang tanong, at walang link sa unang sagot.
