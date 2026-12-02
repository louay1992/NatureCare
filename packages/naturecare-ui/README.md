# @naturecare/ui

The shared NatureCare design kit for the marketer and captain apps. React Native core `Animated`, `react-native-svg`
and `expo-linear-gradient` only, so it runs in both apps and on the web export.

- `NatureCareUIProvider`, `useUITheme`, `useReduceMotion`: semantic theme mapped once per app (`KitBridge`).
- `AnimatedLogo`: the emblem assembled from the actual logo, then handed over to the app logo; `mode="wait"` loops.
- `ToastProvider` / `useToast`, `Tooltip`, `Stepper`, `SkeletonBlock` / `SkeletonCard` / `SkeletonList`,
  `MeaningBadge` (four meanings), `StateGlyph`, `ScreenTransition` (forward, back, fade, expand, rise, pop).

Apps import it as `@naturecare/ui`: `metro.config.js` maps the name and resolves its dependencies from the app, and
`tsconfig.json` maps the types. Review every component in the captain gallery: `EXPO_PUBLIC_KIT_GALLERY=1`.
The binding design and motion standard is `docs/design-quality-standard.ar.md`.
