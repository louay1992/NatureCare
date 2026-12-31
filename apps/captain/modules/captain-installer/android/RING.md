# The ring of a fast order (`…/installer/ring`)

An offer of a fast order rings the captain's phone for one full minute, with the app closed and the phone locked, silent or on «عدم الإزعاج».
Accepting or declining stops it; opening the phone or the page does not (owner's decision, 29 December 2026).

## How it goes

1. `send-push` sends a high-priority data message `express_ring` that dies with the offer (`supabase/functions/_shared/express-ring.ts`).
2. `CaptainPushService` hands it to `Ringer`, the one owner of the state: `RingDesk` (what may happen next, pure), `RingStore` (what outlives the
   process), `RingSound` (alarm stream, vibration), `RingNotices` (the notification) and `RingService` (what lets it sound).
3. Phone locked: `RingActivity`, over the lock. Phone in use: a card at the top. Captain app open: the app's own card (`src/ui/RingLayer.tsx`).
4. The answer goes from the phone to `native-device` (`offer_accept`, `offer_decline`) with the phone's own secret, without opening the app.
5. `express_ring_end` stops his other phones, and says why an offer was withdrawn.

The words are in `RingWords.kt` only: the app shows what the phone says. Locked, the page never names the customer, the phone or the address.
The amounts stay off a locked phone too when the captain hides them in the app, or when his phone hides private words on its lock.

A touch never answers what has only just come: an offer, a question or buttons that come back take no answer in their first 600 ms
(`RingDesk.SETTLES`, and the same in `RingCard.tsx`), because the finger was on its way to what stood there before. The time counts from the
moment the card stands before him, and again each time it shows itself once more (`RingDesk.comes`).

One of the two stands before him, the page or the card, and never both:

- While the page is in sight its card is silent; otherwise the card of a second offer would cover the page that shows that offer.
- He folds the page, or opens something over it: the card comes to him there (`nudge`, `away`). A page that only blinks while the phone wakes,
  or that he switched dark, shows none.
- The offer under his hand keeps its place for twelve seconds after his last touch (`RingDesk.BUSY`), and as long after he is told that his answer
  did not arrive: he is about to give it again. The next one rings after it, a full minute.
- «لاحقاً» on an answered order shows the next offer when one rings, and «افتح الهاتف» leads to the order he pressed it for, whatever came since.
- When the minute ends, a page that nobody has touched folds into its quiet card. The one he opened or touched stays until the screen goes dark.
- Android 14 and later let him sweep the card away. It is back within a second and the ring never broke: only his answer ends it. Up to Android 13
  a sweep leaves such a card where it is, and one pushed up out of his sight stands in the shade; both ring on.

A page of the app may take his answer to the server itself (`carry`). The phone is silent meanwhile, for fifteen seconds at most. When that page
ends without a word of the server, the phone asks how the offer stands, because `express_ring_end` never goes to the phone that answered.

A phone he left for another one is silent: the server rings and hears it no more once the app was opened on the other phone more than seven days
after it (`ring_claims`). His only phone always rings, and an app that stays open says once a day that it is used (`saysAgain`).
`express_rings` keeps when each phone rang and whether the answer came from the ring (`rang_at`, `answered_at`). Nothing reads or clears it yet.

## Android's rules behind it

- The service is `specialUse`, not `shortService`: Android 17 mutes a short service that has no page on the screen.
- When `targetSdk` becomes 37, sound from the background also needs the exact-alarm permission. Read
  <https://developer.android.com/about/versions/17/changes/bg-audio> first.
- A full-screen page opens only for a new notification, so every offer has its own notification id.
- A service that leaves before it has shown a card takes the whole app with it, so one whose offer is already gone shows a card first
  (`RingService.finish`).
- `USER_PRESENT` comes from the part of the phone that draws the lock, which is another app to Android: its receiver has to be an exported one.
- Android closes an app behind the captain and keeps its window in the list of recent apps. That window starts again from its first intent, and the
  link of «افتح الطلب» comes before React listens. `plugins/with-latest-link.js` keeps it on the window, for this notice and every other one.
- An app gets one broadcast at a time. Without the service a touch of the card stays open while his answer is on its way, so that the phone does not
  stop the app, but never for more than seven seconds: the next touch and a withdrawal wait behind it (`Ringer.hold`).
- Android 14 and later let the captain refuse the full-screen page: he then gets a card that rings. The page «رنين الطلب السريع» says so.
  Without that page nothing of ours may light a dark phone: it rings, and once he lights it the card stands folded on the lock. A touch opens the page.
- Xiaomi keeps two more switches of its own (show on the lock, open from the background) and may stop closed apps.
- No app can ring in total silence, or after «فرض الإيقاف» until it is opened again.
- When Android lets no service start (the message came without its allowance), the phone's own loud notice rings in its place, on the channel
  `express_ring_phone`. The app may be frozen then, so the phone takes that notice away by itself at its time, and this wakes the app for what
  comes next.
  - It is posted once and left alone. Android ends its sound when the notice is posted again quietly, or within a second of another sound of the
    app. So a change on it is a new sound, and waits until 1.5 seconds after the app's last one (`RingNotices.pause`).
  - His answer silences it at once, before any service is there. A page before his eyes lets the service start, and the app's own ring goes on from
    there, as strong as it would be by then (`Ringer.stands`).
  - It outlives the app that posted it. A new process finds it (`RingNotices.standing`) and ends it when it takes over.
  - It always has the first tone, and Android silences it when he sweeps the card up or opens the shade; ours goes on.
  - A captain who does not want a silent phone to be heard gets the card alone, without a sound.

## Trying it on a phone

`tests/acceptance/captain_ring_android.py` drives a real Android with the app, its own server and the messages of `express-ring.ts`; only
Google's delivery is played. It runs in `captain-transfer-acceptance.yml` (job `ring`): all its cases on Android 15, and those that an older phone
meets differently (the lock, the card, silence) on Android 11 too, in the part `older`. Everything he can press on the page has an id
(`res/values/nc_ring.xml`), because uiautomator never finds a page at rest that counts every second: the test reads the page's own views.

## Files made outside the repository

- `res/font/nc_ring_*.ttf`: Alexandria 400, 700 and 800, cut from the variable font and reduced to Arabic, Latin and digits.
  SIL Open Font License 1.1, text in `OFL-Alexandria.txt`. A notification cannot use them: Android draws its text in the phone's own font.
- `res/raw/nc_ring_*.wav`: three tones composed for NatureCare, each one seamless period (24 kHz, mono). No sampled sound in them.
- `res/drawable-nodpi/nc_ring_*.webp`: the ground, the leaf and the petal of the approved design, drawn from NatureCare's own mark.
