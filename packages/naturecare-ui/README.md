# @naturecare/ui

The shared NatureCare design kit for the marketer and captain apps. React Native core `Animated`, `react-native-svg`
and `expo-linear-gradient` only, so it runs in both apps and on the web export.

- `NatureCareUIProvider`, `useUITheme`, `useReduceMotion`: semantic theme mapped once per app (`KitBridge`).
- `AnimatedLogo`: the emblem assembled from the actual logo, then handed over to the app logo; `mode="wait"` loops.
- `ToastProvider` / `useToast`, `Tooltip`, `Stepper`, `SkeletonBlock` / `SkeletonCard` / `SkeletonList`,
  `MeaningBadge` (four meanings), `StateGlyph`, `ScreenTransition` (forward, back, fade, expand, rise, pop).
- `OfferTag`: one-line promotional tag (gold, brand, attention, deal) for store offers and new items; not a status badge.
- Time-limited discounts (offers phase 2, server `20261207020000`), the same pieces in both apps:
  - `DiscountTag`: the solid gold «−20%» / «خصم 10,000» tag (`short` reads an amount «−10,000» in a narrow pill).
  - `OfferPrice`: the price now with the regular price struck. The line draws right to left once a session per
    `drawKey`; `emphasize` pops a quoted amount that replaced an earlier one; `stacked` puts the struck price under it.
    Beside it when both fit, else it wraps to its own line, never cut. Still under reduced motion.
  - `OfferCountdown` / `useOfferCountdown`: «ينتهي خلال 5 س 20 د», «حتى الجمعة» (`short` for a card), re-read only when
    its words can change; no animation. `OfferStock`, `OfferLineTag` (an order line's «العنوان · −20%»), `OfferPanel`
    (the product page's offer box) and `OfferSavings` (the customer's saving, rolling digits).
  - Pure rules in `offer.ts` (labels, reading the server's offer, countdown, limits, savings, ended offers), tested in
    `apps/marketer/tests/offers.test.ts` and `apps/captain/tests/offers.test.ts`.
- Product options (phase 3, server `20261207030000`, `docs/product-options.ar.md`):
  - `OptionPicker`: a family's options as colour circles (when they have colours) or text chips, one radio group. The
    choice is one indicator that glides between options (220ms, Reanimated); reduced motion moves it at once. An option
    out of stock stays in place, dimmed (a slash across its circle, its chip's word struck), cannot be chosen, and says
    why in its spoken name and in the `note` line.
  - `OptionSwatches`: a catalogue card's still hint of a family: «6 خيارات», up to a few colour dots, then «+N».
  - The rules (which option opens, names, counts, lookups by option id) live in the marketer app,
    `apps/marketer/src/live/storefront/options.ts`, tested in `apps/marketer/tests/product-options.test.ts`.
- Boxes and sachets (phase 4, server `20261207040000`, `docs/packs.ar.md`):
  - `PackPair`: closed boxes on the right, open sachets on the left, each a tile with its figure, name and what is
    held; a side can open its product. After an action the figures settle (up arrives from below) and one dot travels
    the way the stock went while the receiving tile glows once (420ms); reduced motion changes the figures only.
  - The captain's stock section builds its card and sheet on it with `CountStepper` and `BalanceShift`; the rules
    live in `apps/captain/src/domain/packs.ts`, tested in `apps/captain/tests/packs.test.ts`.
- `StatePanel`: empty and error states with an icon tile, a title, one line of help and one action.
- `Arrival`: the rare entrance of something earned (a new voucher): the card rises and a gold ring breathes out once.
- Pending changes, one pattern for every setting that waits for a confirmation:
  - `useDraft(applied, fields, { save })` keeps the draft and counts, describes, undoes and applies its changes.
  - `DraftField` lists what a surface can change; `compare: "set"` ignores order.
  - `ChangesBar` is the «N تغييرات · تجاهل · مراجعة» bar: it rises once, and only its count pops after that.
  - `ChangeRow` is one row of the review: before ← after, with its own undo.
  - `draftProblem(message)` marks a save failure whose message the user should read.
- `PumpCounter`: the rolling-digit amount (fuel-pump drum). Wheels roll the way the number moves, wrap through 9→0,
  carry on when caught mid-roll, and a leading digit grows or collapses in place; `drum` adds recessed slots.
- `PumpMeter` («عدّاد الكازية»): what stays available while an amount is typed, a gauge that drains from the right with
  labelled quick-pick ticks («¼», «½»), the attention colour (one shake, one haptic) when the request goes over (the
  words belong to the amount field); `compact` (and any hidden balance) is the one-row form, `enterDelay` waits for a
  hand-off. The night theme passes `heroEdge` for a 1px edge on the dark page.
- `SlideToConfirm`: right-to-left slide with a liquid fill that wipes the label, chevron→plane morph, armed dock,
  launch, a sending sheen, a drawn check on success and a shake on failure. Without dragging, a tap primes it and a
  second tap within three seconds sends (WCAG 2.5.7). One accessible button (activate action, Enter/Space on the web).
  `onConfirm` may return a promise: settling before sending started brings the thumb home quietly.
- `CategoryCircles`: one row of round category pictures with their names under them, equal places so the row never
  moves; choosing one dips its circle to 96% and back in 180ms, draws a ring in the focus colour and turns its name bold,
  while the previous ring fades out. `action` items (the directory's «المزيد») never take the ring.
- `PromoBanner`: the catalogue's wide banner: words and a small filled button on the right, the picture on the left over a
  warm accent gradient with a glow and three rays; one button that opens what it shows, settling in once.
- Haptics: components call `onHaptic(kind)` (`HapticKind`); each app plays it through its own feedback layer.
- The moving gallery of cards (Reanimated, so imported from its own path, not the index):
  `@naturecare/ui/src/CardGallery`.
  - `CardGallery`: a centred card over the item's blurred backdrop, with the neighbours' edges in view. The drag
    follows the finger, with a lean and a backdrop tied to its progress, then a 300 ms ease-out settle (200 ms with
    reduced motion). RTL: the next card waits on the left.
  - Only the middle card is read, with next/previous actions. A tap on a neighbour brings it forward, and the action
    stays under the gallery.
  - The app draws the card, the overlay, the backdrop and the footer. It is used by the rewards store,
    «استثماري المختار» and «الفرص الجماعية».
  - `ViewToggle` is the «بطاقات / قائمة» switch, with a sliding pill. `RevealRing` rings the row she lands on in the
    list.
  - The rules live in `gallery.ts` (position, flick target, card pose, window, counter, reveal) and are tested in
    `apps/marketer/tests/reward-gallery.test.ts`.
- Pure rules, tested in `apps/marketer/tests`: `meter.ts`, `drum.ts`, `slide.ts`, `color.ts` (`withAlpha`), `gallery.ts`.

Apps import it as `@naturecare/ui`: `metro.config.js` maps the name and resolves its dependencies from the app, and
`tsconfig.json` maps the types. Review every component in the captain gallery: `EXPO_PUBLIC_KIT_GALLERY=1`.
The binding design and motion standard is `docs/design-quality-standard.ar.md`.
