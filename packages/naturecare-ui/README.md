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
- Free-piece offers (phase 5, server `20261207050000`, `docs/offers-free-pieces.ar.md`): «1+1», «2+1» and «هدية».
  - `FreeOfferTag`: the solid gold «1+1» / «2+1» / «هدية» tag on a card and a page; `FreeOfferPanel`: the page's box
    (terms, how long, free pieces left, per-order limit, and the app's own notes such as «القطع المجانية بلا ربح ولا نقاط»).
  - `FreeLineTag`: a line's role (paid «1+1 · العنوان», trigger «يجلب هدية · العنوان», free «هدية»); `FreeBadge`: «هدية», the gold tag of every free piece (1+1, 2+1, a gift offer or a basket gift), which `FreeLine` shows above the line's value 0 (`zero`).
  - `FreeLine`: the free pieces as their own line with «أُضيفت قطعة مجانية بعرض 1+1». Arriving, it rises and fades in
    (280ms), its gift disc pops (ease.pop, 320ms) and a gold wash lights it once; more pieces pop the disc again. Only
    when it appears after her own change or a new quote (`arriveOnMount`); reduced motion shows it in place.
  - `FreeHint`: below the condition, «أضيفي قطعة لتحصل الزبونة على قطعة مجانية بعرض 1+1» (still).
  - Pure rules in `freeOffer.ts` (reading the catalogue's and a line's offer, the tag's words, terms, free pieces, the
    next set, limits, the hint in her words or his, the arrival message, a line's role, free and sold lines), tested
    in `apps/marketer/tests/free-offers.test.ts` and `apps/captain/tests/free-offers.test.ts`.
  - `FreeLine` takes the gift's picture (`image`) for a basket gift; `freeEditMin` holds a paid line at its condition
    in «تعديل المنتجات».
  - `GiftPrompt` (owner, 7 December 2026): the gift window, once the product that brings a gift reaches the cart:
    «منتج «…» الذي أضفتِه للسلة مؤهل للحصول على منتج «…» بشكل مجاني» with «إضافة للسلة» and «تجاهل العرض»
    (`giftPromptCopy`, her words or his). The Celebration window with `GiftBoxArt`: the lid pops up and tips its start
    edge (380ms, ease.pop), the gift's picture rises out of the box (420ms), three sparkles twinkle once and the ring
    breathes; reduced motion shows the box open. Closing keeps the gift; only «تجاهل العرض» leaves it out.
- Basket-value gifts (phase 6, server `20261207060000`, `docs/offers-basket.ar.md`): a gift once the counted products
  reach a tier at the console prices; offer products are not counted.
  - `BasketBar`: the bar toward the next tier from the server's `basket` («بقي 46,000 ل.س للحصول على هدية مجانية
    مميزة», then «بقي 50,500 ل.س لهدية مجانية أكبر»; owner, 7 December 2026), the counted value at the console prices and
    the rule. It grows from empty with a new quote (GoalBar, 360ms). A tier reached runs the fill to the end and says
    «قيمة السلة مؤهلة للحصول على هدية مجانية مميزة» (a tier with several gifts shows the gift icon); as it lands (200ms) the disc swells 1 → 1.16 → 1, a gold ring breathes out, six sparks fly and a gold
    wash lights the card once, with a «success» haptic; with a higher tier ahead the words toward it fade in (220ms)
    and the fill sets out from its new share (after 680ms). Reduced motion draws the value, the haptic remains.
  - `BasketTiers`: before any quote (the cart), the live tiers, lowest first, each gift with its picture and threshold.
  - The gift is her choice (server `20261207130000`): reaching a tier adds nothing by itself.
    - `BasketGiftOffer`: «قيمة السلة مؤهلة للحصول على هدية مجانية مميزة» with the eligible gifts in a `GiftStack` and
      «أضيفي هدية» («أضف هدية» for the captain), which opens the app's sheet (or inline list) around
      `BasketGiftList`; once picked it names the gift with «تغيير الهدية» and «إزالة الهدية». The card rises 8px and
      fades in (280ms, ease.out) and its pictures pop in 45ms apart (320ms, ease.pop); a pick swaps its words with a
      short fade (180ms); the gift line itself is the quote's `FreeLine` («هدية», 0). Reduced motion draws it in place.
    - `BasketGiftList`: a radio group of the eligible gifts (picture, name, pieces, the tier when several), each with
      «هدية» and 0; the picked row reads «مضافة».
    - `withBasketGift(items, gift)` sends the pick as an item `{"basket_gift": id}`; `basketChosen`, `basketChoices`,
      `basketOfferCopy` and `basketOfferLine` give the pick, the gifts a counted value reaches and the words.
  - Pure rules in `basket.ts` (live tiers, the server's `basket`, the captain's prediction `basketProgressFor`, the
    words in her voice or his, the gift's picture, the edit note), tested in `apps/marketer/tests/basket.test.ts`
    and `apps/captain/tests/basket.test.ts`. Amounts come from the server; the apps never price the gift themselves,
    except the captain's private sale, which predicts from the catalogue's console prices until his sale is sent.
- `StatePanel`: empty and error states with an icon tile, a title, one line of help and one action.
- `Landing`: the entrance of whatever must be read or pressed (a result, an error, an instruction, a button). It always
  ends visible, even if its animation is cut short or never reports; never use Reanimated's `entering` for these
  (`docs/entering-animations.ar.md`, `testing/`, run by each app's own tests). `landRun` gives the same promise to an
  entrance with a value of its own (one that replays, or shares its value with an exit).
  What waits for an animation's end (a window taken away, a step swapped, a button freed) goes through `landRun`,
  `landFade` or, for a Reanimated shared value, `landTiming` (imported from `@naturecare/ui/src/landTiming`): they land at
  a deadline when the end is never told. A plain `.start(callback)` or `withTiming(…, callback)` fails each app's tests.
- `Arrival`: the rare entrance of something earned (a new voucher): the card rises and a gold ring breathes out once.
- Pending changes, one pattern for every setting that waits for a confirmation:
  - `useDraft(applied, fields, { save })` keeps the draft and counts, describes, undoes and applies its changes.
  - `DraftField` lists what a surface can change; `compare: "set"` ignores order.
  - `ChangesBar` is the «N تغييرات · تجاهل · مراجعة» bar: it rises once, and only its count pops after that. Its flower
    lights one leaf per change (`ChangesFlower`). Give it `changes` and `onUndo` and a press on the count opens the list
    above the bar, each change before ← after with its own undo; `action` puts one button of approval in the bar itself.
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
