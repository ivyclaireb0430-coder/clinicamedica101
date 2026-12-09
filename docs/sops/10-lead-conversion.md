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
