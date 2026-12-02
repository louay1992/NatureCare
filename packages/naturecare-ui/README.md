# @naturecare/ui

The shared NatureCare design kit for the marketer and captain apps. React Native core `Animated`, `react-native-svg`
and `expo-linear-gradient` only, so it runs in both apps and on the web export.

- `NatureCareUIProvider`, `useUITheme`, `useReduceMotion`: semantic theme mapped once per app (`KitBridge`).
- `AnimatedLogo`: the emblem assembled from the actual logo, then handed over to the app logo; `mode="wait"` loops.
- `ToastProvider` / `useToast`, `Tooltip`, `Stepper`, `SkeletonBlock` / `SkeletonCard` / `SkeletonList`,
  `MeaningBadge` (four meanings), `StateGlyph`, `ScreenTransition` (forward, back, fade, expand, rise, pop).
- `OfferTag`: one-line promotional tag (gold, brand, attention) for store offers and new items; not a status badge.
- `StatePanel`: empty and error states with an icon tile, a title, one line of help and one action.
- `Arrival`: the rare entrance of something earned (a new voucher): the card rises and a gold ring breathes out once.
- Pending changes, one pattern for every setting that waits for a confirmation:
  - `useDraft(applied, fields, { save })` keeps the draft and counts, describes, undoes and applies its changes.
  - `DraftField` lists what a surface can change; `compare: "set"` ignores order.
  - `ChangesBar` is the «N تغييرات · تجاهل · مراجعة» bar: it rises once, and only its count pops after that.
  - `ChangeRow` is one row of the review: before ← after, with its own undo.
  - `draftProblem(message)` marks a save failure whose message the user should read.

Apps import it as `@naturecare/ui`: `metro.config.js` maps the name and resolves its dependencies from the app, and
`tsconfig.json` maps the types. Review every component in the captain gallery: `EXPO_PUBLIC_KIT_GALLERY=1`.
The binding design and motion standard is `docs/design-quality-standard.ar.md`.
