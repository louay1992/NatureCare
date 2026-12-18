# 020 — Let the captain's free-piece line leave softly, and give his +/- stepper the kit's press and figure tick

- **Status**: DONE
- **Commit**: 690ad267
- **Severity**: MEDIUM
- **Category**: 8. Missed opportunities + 3. Physicality + 4. Interruptibility + 7. Cohesion & tokens
- **Estimated scope**: 3 files. `apps/captain/src/ui/PrivateSale.tsx` (about 35 changed lines),
  `apps/captain/src/ui/EditItems.tsx` (the `Stepper` rewritten, about 45 lines, plus 3 import lines),
  `apps/captain/src/ui/easing.ts` (one new curve, 4 lines). No kit file changes.

## Run order and overlap with other plans

- **Run this plan after plan 018** (`plans/018-captain-private-sale-motion.md`). 018 edits the same file,
  `apps/captain/src/ui/PrivateSale.tsx`: it rewrites the file header (lines 1-4), adds
  `import { duration, pressTo } from "@naturecare/ui/src/motion";` after line 27, adds `const FLIGHT_MS = duration.screen;`
  after line 37, and changes the card press (184-185), `CartButton` (253-264), `Flight` (287-319) and `drop` (580). After
  018, the import on line 20 sits 1 line lower, lines 38-252 sit 5 lines lower, and every line from 313 on (the whole
  cart form, `PrivateSection` and `PrivateCard`, which this plan edits) sits 23 lines lower than the numbers quoted
  here, which are from commit 690ad267. **Find every anchor by its quoted text, not by its line number.** This plan
  relies on 018's `duration` import and must never undo or re-edit anything 018 changed.
- Plans 013-017 do not edit any file this plan edits. No plan among 001-018 edits `EditItems.tsx` or `easing.ts`.
- Plans 019 and 021-024 were written at the same time as this one. As written, none of them edits `PrivateSale.tsx`,
  `EditItems.tsx` or `easing.ts` (022 names `easing.ts` only to leave this plan's `KIT_EASE_OUT` alone; 022 and 023 edit
  the kit's `FreeOffer.tsx`, which this plan only quotes, and they run after this one). Before you start, read
  `plans/README.md` and every plan numbered 019 or above anyway; if one now edits `PrivateSale.tsx`, `EditItems.tsx` or
  `easing.ts`, run them one after the other (lower number first) and re-find this plan's anchors by their quoted text.

## Problem

### (a) The free pieces vanish at once when «−» drops a cart line below its offer's condition

In the captain's private-sale cart («السلة»), each line of a product with a free-piece offer (1+1, 2+1, a gift) has one
slot under its stepper that holds either the kit's `FreeLine` (the free pieces the line brings now) or its `FreeHint`
(what is missing for them). `FreeLine` arrives with motion (`arriveOnMount`: it rises 8px and fades in over 280ms, its
gift disc pops), but when «−» takes the line below the condition the `FreeLine` is unmounted in one frame and the
`FreeHint` is mounted in the same frame; «+» back over the condition does the reverse, with the hint cut off:

```tsx
// apps/captain/src/ui/PrivateSale.tsx:415-417 — current
            {sale.line && sale.offer && <FreeLine name={sale.line.name} qty={sale.line.qty} note={freeLineNote(sale.offer)} zero={money(0, currency)} message={sale.message} arriveOnMount testID={"cart-free-line-" + l.product.id}
              icon={(ink) => <Icon name="gift" size={17} color={ink} />} />}
            {sale.hint && <FreeHint text={sale.hint} testID={"cart-free-hint-" + l.product.id} icon={(ink) => <Icon name="gift" size={15} color={ink} />} />}
```

The basket gift (`هدية السلة`) the captain picks is the same kit `FreeLine`; it arrives with motion and also disappears
in one frame when he removes it, picks another, or the cart falls below the tier:

```tsx
// apps/captain/src/ui/PrivateSale.tsx:444-445 — current
      {gift && <FreeLine key={gift.product_id} name={gift.name} qty={gift.get_qty} note={`هدية السلة «${gift.title}»`} zero={money(0, currency)} message={`أُضيفت هدية السلة: ${gift.name}`} arriveOnMount
        image={gift.image} icon={(ink) => <Icon name="gift" size={17} color={ink} />} testID="cart-basket-gift" />}
```

The kit leaves the exit to the app on purpose; its motion map says so:

```tsx
// packages/naturecare-ui/src/FreeOffer.tsx:19-21 — the kit (not edited)
//   - Leaving (below the condition, offer removed): the app's own list exit (a short fade) takes the line away.
//   - Tags, badges, the panel and the hint never move on their own: they are read with what carries them.
// Reduced motion: everything is in place at once; the haptic and the announced words remain.
```

```tsx
// packages/naturecare-ui/src/FreeOffer.tsx:198 — the kit (not edited)
/** Below the condition: what is missing for the free pieces. Still; the app's list brings it in and takes it away. */
```

(The map's reduced-motion line is about the kit's own motion: the line's rise, pop and wash. This plan keeps it: under
reduced motion the kit line still arrives in place at once, and only the app's opacity fade around it plays.)

The captain app never does that, so a gift the captain just watched arrive is gone in one frame, and the card below
jumps up. This is the moment he learns the customer lost a free piece, so a short fade belongs here.

### (b) The captain's +/- stepper gives no press feedback and the figure never ticks

`Stepper` (used in the cart at `PrivateSale.tsx:411` and in the order edit sheet at `EditItems.tsx:179`) is two bare
`Pressable`s around a `Text`. A press changes nothing under the finger, and the figure changes in place:

```tsx
// apps/captain/src/ui/EditItems.tsx:340-362 — current
/** `max`: the most this line can take (an offer's limit, the stock); «+» rests there. `min`: the least it may keep (an
 *  offer's condition); «−» rests there, and the line's own remove button takes the whole product out. */
export function Stepper({ value, onChange, label, max, min }: { value: number; onChange: (v: number) => void; label: string; max?: number; min?: number }) {
  const { colors, s } = useTheme();
  const box = { minWidth: 44, minHeight: 44, borderRadius: 22, alignItems: "center" as const, justifyContent: "center" as const, backgroundColor: colors.soft };
  const full = max != null && value >= max;
  const least = min != null && value <= min;
  return (
    <View style={[s.row, { gap: 6 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={"زيادة " + label} accessibilityState={{ disabled: full }} disabled={full}
        onPress={() => onChange(value + 1)} style={[box, full && { opacity: 0.4 }]}>
        <Icon name="plus" size={18} />
      </Pressable>
      <Text style={{ fontWeight: "700", minWidth: 28, textAlign: "center", fontVariant: ["tabular-nums"] }} accessibilityLabel={`الكمية ${value}`}>
        {value}
      </Text>
      <Pressable accessibilityRole="button" accessibilityLabel={"إنقاص " + label} accessibilityState={{ disabled: least }} disabled={least}
        onPress={() => onChange(value - 1)} style={[box, least && { opacity: 0.4 }]}>
        <Icon name="minus" size={18} />
      </Pressable>
    </View>
  );
}
```

The kit's `CountStepper` (the same control in both apps' newer screens, and in the captain's own `Packs.tsx:128`) already
has both: each +/- dips to 95% and the figure ticks 7px in the direction of the change.

```tsx
// packages/naturecare-ui/src/CountStepper.tsx:38-50 — the kit's figure tick (not edited)
  const tick = useRef(new Animated.Value(0)).current;
  const [focused, setFocused] = useState(false);
  const shown = useRef(value);
  useEffect(() => {
    const before = shown.current;
    shown.current = value;
    if (reduced || focused || before == null || value == null || before === value) return;
    // Up: the new figure arrives from below; down: from above.
    tick.setValue(value > before ? 7 : -7);
    const run = Animated.timing(tick, { toValue: 0, duration: duration.press, easing: ease.out, useNativeDriver: native });
    run.start();
    return () => run.stop();
  }, [value, reduced, focused, tick]);
```

```tsx
// packages/naturecare-ui/src/CountStepper.tsx:69 — the figure's wrapper (not edited)
          <Animated.View style={{ alignSelf: "stretch", opacity: tick.interpolate({ inputRange: [-7, 0, 7], outputRange: [0.5, 1, 0.5] }), transform: [{ translateY: tick }] }}>
```

```tsx
// packages/naturecare-ui/src/CountStepper.tsx:86-95 — the kit's StepButton (not edited)
function StepButton({ kind, enabled, label, onPress, testID }: { kind: "less" | "more"; enabled: boolean; label: string; onPress: () => void; testID?: string }) {
  const { theme } = useType();
  const reduced = useReduceMotion();
  const press = useRef(new Animated.Value(1)).current;
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !enabled }} disabled={!enabled} onPress={onPress} hitSlop={6}
      onPressIn={() => pressTo(press, 0.95, duration.press, reduced)}
      onPressOut={() => pressTo(press, 1, duration.feedback, reduced)}>
      <Animated.View style={{ width: touch + 8, height: touch + 8, borderRadius: (touch + 8) / 2, alignItems: "center", justifyContent: "center",
        backgroundColor: kind === "more" ? theme.brandFill ?? theme.brand : theme.brandSoft, opacity: enabled ? 1 : 0.4, transform: [{ scale: press }] }}>
```

`StepButton` and the tick are not exported (`packages/naturecare-ui/src/index.ts:106` exports `CountStepper` only), and
`StepButton` draws with the kit theme's brand colours and a 52pt box, not the captain's 44pt `colors.soft` boxes. So
this plan reproduces the two pieces inside `EditItems.tsx` with the captain's own look, instead of exporting them.

### (c) CT-6: the last hand-typed curves in `PrivateSale.tsx`

After plan 018 moves the add-to-cart flight and the card press onto the kit, three motions in the same file still use
React Native's built-in curves and one a hand-typed duration:

```tsx
// apps/captain/src/ui/PrivateSale.tsx:572 — current (PrivateSection: the "my private orders" section appears)
      if (motion) Animated.timing(appear, { toValue: 1, duration: 350, easing: Easing.out(Easing.cubic), useNativeDriver: native }).start();
```

```tsx
// apps/captain/src/ui/PrivateSale.tsx:666-672 — current (PrivateCard: the new order jumps from the cart into the section)
      Animated.parallel([
        Animated.timing(x, { toValue: 0, duration: 520, easing: Easing.out(Easing.cubic), useNativeDriver: native }),
        Animated.timing(y, { toValue: 0, duration: 520, easing: Easing.bezier(0.3, -0.45, 0.4, 1), useNativeDriver: native }),
        Animated.sequence([
          Animated.timing(scale, { toValue: 1.06, duration: 520, easing: Easing.out(Easing.quad), useNativeDriver: native }),
          Animated.spring(scale, { toValue: 1, useNativeDriver: native, speed: 14, bounciness: 12 }),
        ]),
```

Plan 018 did not cover these (its boundaries leave `PrivateSection`'s entrance and `PrivateCard` alone, and its step 9
keeps the `Easing` import for exactly these lines).

## Target

| Moment | What he sees | Values |
| --- | --- | --- |
| «−» takes a cart line below its offer's condition | The free-pieces line fades out where it was; the hint fades in in the same slot. | `FreeLine` wrapper: `exiting` `FadeOut.duration(duration.exit /* 200, = the kit's freeLineTiming.remove */).easing(KIT_EASE_OUT /* bezier(0.16, 1, 0.3, 1), the kit's ease.out */)`. `FreeHint` wrapper: `entering` `FadeIn.duration(duration.feedback /* 180 */).easing(KIT_EASE_OUT)`. Opacity only. |
| «+» takes it back over the condition | The hint fades out (200ms) while the kit `FreeLine` plays its own unchanged arrival (rise 8px + fade in 280ms, disc pop, gold wash). | `FreeHint` wrapper: `exiting` = the same `freeOut`. `FreeLine` gets **no** `entering`: the kit arrival stays the only one. |
| He removes the basket gift, picks another, or the cart falls below the tier | The gift line fades out over 200ms; a newly picked gift arrives with the kit's arrival. | The gift's wrapper: `exiting` = `freeOut`, `key={gift.product_id}` on the wrapper. |
| The cart sheet opens | Nothing fades in on opening: every hint is already there, as today (the kit `FreeLine` keeps its own arrival on open, unchanged). | The cart's root wrapped in `<LayoutAnimationConfig skipEntering skipExiting>`. |
| A whole cart line leaves («−» at 1), or the cart closes | The card goes at once, as today; no ghost of a free line stays behind it. | Each cart line wrapped in `<LayoutAnimationConfig key={l.product.id} skipExiting>`; the root's `skipExiting` covers the basket gift. Reanimated otherwise plays a child's `exiting` when an ancestor unmounts and keeps the removed card on screen until it ends. Native only: Reanimated's web build ignores `skipExiting` (`setShouldAnimateExitingForTag` is a no-op in `react-native-reanimated/src/ReanimatedModule/js-reanimated/JSReanimated.ts`), so on the web preview a free line may still fade for 200ms where its card was. |
| Reduced motion (the captain's `motion` flag off: his own setting or the system's) | Gentler, not none: the same opacity fades play (the line fades out 200ms, the hint fades in 180ms and out 200ms, the basket gift fades out 200ms); nothing moves. The kit's `FreeLine` arrives in place at once then (its own decision, `FreeOffer.tsx:21`), so «+» shows the hint fading over a line that is already there. The new words are still announced (the line's polite live region). | `entering`/`exiting` are **not** gated on `motion`; both builders carry `.reduceMotion(ReduceMotion.Never)`, because Reanimated's default `ReduceMotion.System` would skip them under the system setting. This is the captain's own rule for opacity fades (`EditItems.tsx:21`: "Fades are opacity only, so they play under reduced motion too") and the marketer's for the same kit `FreeLine`/`FreeHint` (plan 024). |
| Finger down on a stepper +/- | The round 44pt button dips to 95%. | `pressTo(press, 0.95, duration.press /* 120 */, !motion)`: kit `ease.out`, native driver. |
| Finger up | It returns to 100%, a little softer than the dip, with no overshoot (tens of taps a day). | `pressTo(press, 1, duration.feedback /* 180 */, !motion)`. |
| The figure changes by a tap | The new figure ticks 7px in the direction of the change (up: arrives from below; down: from above) at half opacity, settling in 120ms. | `tick` from `±7` to `0`, `duration.press`, `ease.out`, native driver; opacity `tick.interpolate({ inputRange: [-7, 0, 7], outputRange: [0.5, 1, 0.5] })`. |
| Rapid taps on + or − | Every tap dips and releases from wherever the button is; the figure always shows the latest value and each tick restarts from ±7 (never stacks). | `pressTo` is an `Animated.timing` on one value (it retargets from the current scale); the tick effect stops the previous run before the next `setValue`. |
| Reduced motion, stepper | The button is at 95% while the finger is down and 100% after, with no tween; the figure changes with no tick. | `pressTo(..., true)` = `stopAnimation()` + `setValue`; the tick effect sets `tick` to 0 and returns. |
| CT-6: the private-orders section appears | Same slide-down-and-fade, on the kit clock. | `duration.enter` (280, was 350: an element arriving, and UI motion stays under 300ms; `duration.screen` is for screen changes), `ease.out` (was `Easing.out(Easing.cubic)`). |
| CT-6: a new order jumps from the cart into the section | Same arc and spring settle; the horizontal travel uses the kit's on-screen move curve, like the add-to-cart flight after plan 018; the grow to 106% uses the kit's arrival curve. | `x`: `ease.inOut` (was `Easing.out(Easing.cubic)`); `scale` to 1.06: `ease.out` (was `Easing.out(Easing.quad)`). Unchanged: the 520ms (a rare, celebratory move with no kit token, matched to the `y` arc), the `y` curve `Easing.bezier(0.3, -0.45, 0.4, 1)` (its negative control point *draws* the arc: it is the path, not a UI easing), and the spring `speed: 14, bounciness: 12`. |

Target code, `apps/captain/src/ui/easing.ts` (whole file after the edit):

```ts
// The Reanimated curves used across the captain's motion (Emil Kowalski's set, as in the marketer app): a strong
// ease out for anything entering or leaving, an ease in-out for something that moves or resizes while on screen, and
// the kit's own ease out for layout animations that take a kit component in or out.
import { Easing } from "react-native-reanimated";

export const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
export const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);
/** The kit's ease.out (packages/naturecare-ui/src/motion.ts: bezier(0.16, 1, 0.3, 1)) as a Reanimated curve, so a kit
 *  component that arrives on it (FreeLine) also leaves on it. Reanimated runs a layout animation's easing as a worklet,
 *  and the kit's core-Animated function is not one, so it cannot be passed in directly. */
export const KIT_EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1);
```

Target code, `apps/captain/src/ui/PrivateSale.tsx`:

```tsx
// target — two new import lines right after `import { useAnimatedValue } from "./animation";` (line 20)
import Reanimated, { FadeIn, FadeOut, LayoutAnimationConfig, ReduceMotion } from "react-native-reanimated";
import { KIT_EASE_OUT } from "./easing";
```

```tsx
// target — new lines right after plan 018's `const FLIGHT_MS = duration.screen;`
// The free pieces' slot under a cart line holds the kit's FreeLine or its FreeHint, never both. The line plays its own
// arrival and is taken away by the app with a short fade, as the kit's motion map asks (FreeOffer.tsx); the basket gift
// leaves the same way. The hint fades in and out. Opacity only, so the fades also play with reduced motion (gentler,
// not none), as the edit sheet's do (EditItems.tsx); nothing in the slot ever moves.
const freeOut = FadeOut.duration(duration.exit).easing(KIT_EASE_OUT).reduceMotion(ReduceMotion.Never);
const hintIn = FadeIn.duration(duration.feedback).easing(KIT_EASE_OUT).reduceMotion(ReduceMotion.Never);
```

```tsx
// target — CartForm's return, start (current lines 384-385)
  // Nothing in the cart fades in when the sheet opens (skipEntering). When the whole cart or one of its lines goes, the
  // free-piece fades inside it are skipped (skipExiting): Reanimated would otherwise keep the removed card on screen
  // until a child's fade ends.
  return (
    <LayoutAnimationConfig skipEntering skipExiting>
    <View style={{ gap: 12 }}>
```

```tsx
// target — a cart line's card, start (current lines 399-400)
        return (
          <LayoutAnimationConfig key={l.product.id} skipExiting>
          <View style={[s.card, { padding: 12, gap: 8 }]} testID={"cart-line-" + l.product.id}>
```

```tsx
// target — the free-pieces slot (current lines 415-417)
            {sale.line && sale.offer && (
              <Reanimated.View exiting={freeOut}>
                <FreeLine name={sale.line.name} qty={sale.line.qty} note={freeLineNote(sale.offer)} zero={money(0, currency)} message={sale.message} arriveOnMount testID={"cart-free-line-" + l.product.id}
                  icon={(ink) => <Icon name="gift" size={17} color={ink} />} />
              </Reanimated.View>
            )}
            {sale.hint && (
              <Reanimated.View entering={hintIn} exiting={freeOut}>
                <FreeHint text={sale.hint} testID={"cart-free-hint-" + l.product.id} icon={(ink) => <Icon name="gift" size={15} color={ink} />} />
              </Reanimated.View>
            )}
```

```tsx
// target — a cart line's card, end, and the basket gift (current lines 441-445)
          </View>
          </LayoutAnimationConfig>
        );
      })}
      {gift && (
        <Reanimated.View key={gift.product_id} exiting={freeOut}>
          <FreeLine name={gift.name} qty={gift.get_qty} note={`هدية السلة «${gift.title}»`} zero={money(0, currency)} message={`أُضيفت هدية السلة: ${gift.name}`} arriveOnMount
            image={gift.image} icon={(ink) => <Icon name="gift" size={17} color={ink} />} testID="cart-basket-gift" />
        </Reanimated.View>
      )}
```

```tsx
// target — CartForm's return, end (current lines 487-492)
          setSaving(true);
          void onSubmit(note, gift?.product_id ?? null).finally(() => setSaving(false));
        }}
      />
    </View>
    </LayoutAnimationConfig>
  );
```

```tsx
// target — PrivateSection (current line 572)
      if (motion) Animated.timing(appear, { toValue: 1, duration: duration.enter, easing: ease.out, useNativeDriver: native }).start();
```

```tsx
// target — PrivateCard's landing (current lines 667 and 670; line 668 and 671 unchanged)
        Animated.timing(x, { toValue: 0, duration: 520, easing: ease.inOut, useNativeDriver: native }),
        Animated.timing(y, { toValue: 0, duration: 520, easing: Easing.bezier(0.3, -0.45, 0.4, 1), useNativeDriver: native }),
        Animated.sequence([
          Animated.timing(scale, { toValue: 1.06, duration: 520, easing: ease.out, useNativeDriver: native }),
```

Target code, `apps/captain/src/ui/EditItems.tsx`:

```tsx
// target — imports: line 11 unchanged, then one new line after it
import { duration, ease, native, pressTo } from "@naturecare/ui/src/motion";
```

```tsx
// target — line 13
import { Animated, Image, Pressable, TextInput, View } from "react-native";
```

```tsx
// target — new line right after line 19 (`import { ListLoading } from "./Loading";`)
import { useAnimatedValue } from "./animation";
```

```tsx
// target — replaces lines 340-362 (the whole Stepper, to the end of the file)
/** `max`: the most this line can take (an offer's limit, the stock); «+» rests there. `min`: the least it may keep (an
 *  offer's condition); «−» rests there, and the line's own remove button takes the whole product out.
 *  Motion, as the kit's CountStepper: a +/- dips to 95% under the finger and comes back with no overshoot (tens of taps
 *  a day), and the figure ticks 7px in the direction of the change (up: from below) over duration.press. With reduced
 *  motion the press state is set at once (pressTo) and the figure changes with no tick. */
export function Stepper({ value, onChange, label, max, min }: { value: number; onChange: (v: number) => void; label: string; max?: number; min?: number }) {
  const { s } = useTheme();
  const motion = useMotion();
  const tick = useAnimatedValue(0);
  const shown = useRef(value);
  useEffect(() => {
    const before = shown.current;
    shown.current = value;
    if (!motion) { tick.setValue(0); return; }
    if (before === value) return;
    // Up: the new figure arrives from below; down: from above.
    tick.setValue(value > before ? 7 : -7);
    const run = Animated.timing(tick, { toValue: 0, duration: duration.press, easing: ease.out, useNativeDriver: native });
    run.start();
    return () => run.stop();
  }, [value, motion, tick]);
  const full = max != null && value >= max;
  const least = min != null && value <= min;
  return (
    <View style={[s.row, { gap: 6 }]}>
      <StepperButton icon="plus" label={"زيادة " + label} disabled={full} onPress={() => onChange(value + 1)} />
      <Animated.View style={{ opacity: tick.interpolate({ inputRange: [-7, 0, 7], outputRange: [0.5, 1, 0.5] }), transform: [{ translateY: tick }] }}>
        <Text style={{ fontWeight: "700", minWidth: 28, textAlign: "center", fontVariant: ["tabular-nums"] }} accessibilityLabel={`الكمية ${value}`}>
          {value}
        </Text>
      </Animated.View>
      <StepperButton icon="minus" label={"إنقاص " + label} disabled={least} onPress={() => onChange(value - 1)} />
    </View>
  );
}

/** One +/- of the Stepper: its 44pt round box in colors.soft, dimmed to 40% at its end. The kit's press (pressTo, as
 *  CountStepper's StepButton): in over duration.press, back over duration.feedback, so the release lands a little softer
 *  than the dip. The scale is on the inner view, so the touch area never shrinks. */
function StepperButton({ icon, label, disabled, onPress }: { icon: "plus" | "minus"; label: string; disabled: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const motion = useMotion();
  const press = useAnimatedValue(1);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      onPressIn={() => pressTo(press, 0.95, duration.press, !motion)}
      onPressOut={() => pressTo(press, 1, duration.feedback, !motion)}>
      <Animated.View style={{ minWidth: 44, minHeight: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: colors.soft,
        opacity: disabled ? 0.4 : 1, transform: [{ scale: press }] }}>
        <Icon name={icon} size={18} />
      </Animated.View>
    </Pressable>
  );
}
```

## Repo conventions to follow

- Motion values come from `packages/naturecare-ui/src/motion.ts`: `duration.press` 120, `feedback` 180, `enter` 280,
  `exit` 200, `screen` 320, `stagger` 45; `ease.out` `bezier(0.16, 1, 0.3, 1)`, `ease.inOut` `bezier(0.65, 0, 0.35, 1)`,
  `ease.pop` `bezier(0.34, 1.56, 0.64, 1)`; `pressTo(value, toValue, ms, reduced)`; `native = Platform.OS !== "web"`.
  Exits use `ease.out` too (owner's decision, 15 December 2026); there is no ease-in curve for UI. The press timing for
  this round: press-in `duration.press`, release `duration.feedback`, as the kit's `CountStepper` pair
  (`CountStepper.tsx:92-93`).
- Kit components use core React Native `Animated` on the native driver, transform and opacity only; never move a kit
  component to Reanimated. App code in the captain app already uses Reanimated layout animations around content, and
  this plan follows that, wrapping the kit's `FreeLine`/`FreeHint` from the outside. Exemplar:
  `apps/captain/src/ui/EditItems.tsx:21-24`:
  ```tsx
  // Fades are opacity only, so they play under reduced motion too; only movement (the rise, the glides) is skipped then.
  const fadeIn = FadeIn.duration(150).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);
  const fadeOut = FadeOut.duration(150).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);
  const glide = LinearTransition.duration(200).easing(EASE_IN_OUT);
  ```
  and an exit on the kit's `duration.exit` in `apps/captain/src/ui/InvestDeposits.tsx:51`:
  `const leave = FadeOut.duration(duration.exit).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);`. This plan plays
  its fades always, like `EditItems` (not gated on `motion` like `InvestDeposits.tsx:515`), because reduced motion means
  gentler, not none: an opacity fade is not movement, and without it the slot under reduced motion would swap in one
  frame with no feedback at all. The marketer's plan 024 makes the same choice for the same kit `FreeLine`/`FreeHint`.
- A Reanimated layout animation's easing must be a Reanimated (worklet) curve. The kit's `ease.out` is a core-Animated
  function, so it gets a Reanimated twin in the captain's curve file `apps/captain/src/ui/easing.ts`, beside `EASE_OUT`
  and `EASE_IN_OUT`. The marketer app does the same locally: `apps/marketer/src/live/showcase/ShowcaseRoutines.tsx:22` —
  `const easeOut = Easing.bezier(0.16, 1, 0.3, 1);`.
- Deep import of the kit's motion helpers, as the customer app does: `apps/customer/src/ui.tsx:9` —
  `import { duration, ease, native, pressTo } from "@naturecare/ui/src/motion";`. In `PrivateSale.tsx`, `ease` already
  comes from the `@naturecare/ui` barrel (line 26) and `duration` from plan 018's deep import; do not import them again
  there, and keep the file's own `const native` (line 37).
- `useMotion()` (`apps/captain/src/ui/primitives.tsx:106`) returns `true` when motion is allowed; `pressTo` takes
  "reduced", so pass `!motion`. `useAnimatedValue` comes from `apps/captain/src/ui/animation.ts`.
- The captain app's springy personality (`Animated.spring` with `bounciness` across `apps/captain/src/ui`) stays
  everywhere else. The stepper is the documented exception: it is pressed tens of times a day, so its press is the
  kit's eased dip with no overshoot.
- Arabic RTL is laid out by hand: `s.row` is `flexDirection: "row-reverse"` (`primitives.tsx:990`), so «+» sits at the
  reading start (the right) and «−» at the left. Nothing in this plan moves sideways: the tick is vertical and the
  slot is a fade, so nothing needs mirroring.
- Comments explain decisions in full sentences. Keep every existing comment except the `Stepper` doc comment (extended
  here) and the `easing.ts` header (amended here).

## Steps

0. **Preconditions.** Open `apps/captain/src/ui/PrivateSale.tsx` and confirm plan 018 has run: the file contains
   `import { duration, pressTo } from "@naturecare/ui/src/motion";` and `const FLIGHT_MS = duration.screen;`. If either
   is missing, STOP and report (run 018 first). Confirm `packages/naturecare-ui/src/motion.ts` still exports `duration`
   (`press: 120`, `feedback: 180`, `enter: 280`, `exit: 200`), `ease` (`out: Easing.bezier(0.16, 1, 0.3, 1)`,
   `inOut: Easing.bezier(0.65, 0, 0.35, 1)`), `native` and `pressTo`; if not, STOP and report.

**`apps/captain/src/ui/easing.ts`**

1. Replace the whole file with the **Target** for `easing.ts`: the three-line header comment, the unchanged import, the
   unchanged `EASE_OUT` and `EASE_IN_OUT`, and the new doc comment plus
   `export const KIT_EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1);`.

**`apps/captain/src/ui/EditItems.tsx`** (bottom to top, so the quoted line numbers stay right until each edit)

2. Replace lines 340-362 (from `/** \`max\`: the most this line can take` to the file's last `}`) with the **Target**
   block: the extended doc comment, the new `Stepper`, and the new `StepperButton` after it. Keep the props type of
   `Stepper` byte for byte: both callers (`EditItems.tsx:179`, `PrivateSale.tsx:411`) stay untouched.
3. After line 19 (`import { ListLoading } from "./Loading";`) insert `import { useAnimatedValue } from "./animation";`.
4. Line 13: `import { Image, Pressable, TextInput, View } from "react-native";` becomes
   `import { Animated, Image, Pressable, TextInput, View } from "react-native";`. (`Reanimated` on line 9 is the default
   import of `react-native-reanimated` and does not clash with `Animated`.)
5. After line 11 (the line starting `import { ChangeRow, ChangesBar, DealLineTag,` and ending `} from "@naturecare/ui";`)
   insert `import { duration, ease, native, pressTo } from "@naturecare/ui/src/motion";`. `useEffect` and `useRef` are
   already imported on line 8; `useMotion`, `useTheme`, `Icon` and `Text` on line 14.

**`apps/captain/src/ui/PrivateSale.tsx`** (bottom to top; find each anchor by its quoted text)

6. In `PrivateCard`'s `land` (current lines 667 and 670), change only the two easings:
   `Animated.timing(x, { toValue: 0, duration: 520, easing: Easing.out(Easing.cubic), useNativeDriver: native }),`
   becomes `Animated.timing(x, { toValue: 0, duration: 520, easing: ease.inOut, useNativeDriver: native }),`, and
   `Animated.timing(scale, { toValue: 1.06, duration: 520, easing: Easing.out(Easing.quad), useNativeDriver: native }),`
   becomes `Animated.timing(scale, { toValue: 1.06, duration: 520, easing: ease.out, useNativeDriver: native }),`. The
   `y` line with `Easing.bezier(0.3, -0.45, 0.4, 1)` and the spring after it stay byte for byte.
7. In `PrivateSection` (current line 572), replace
   `duration: 350, easing: Easing.out(Easing.cubic)` with `duration: duration.enter, easing: ease.out` in the line
   starting `if (motion) Animated.timing(appear,`. Nothing else on that line changes.
8. In `CartForm`, the end of its return (current lines 487-492): after the `      />` that closes the
   `label={saving ? "جارٍ إنشاء الطلب…" : "إتمام الطلب"}` `Button` and its `    </View>`, insert
   `    </LayoutAnimationConfig>` before `  );`, as in **Target**.
9. The end of a cart line and the basket gift (current lines 441-445): after the card's closing `          </View>` (the
   one right before `        );` / `      })}`), insert `          </LayoutAnimationConfig>`; then replace the two lines
   `{gift && <FreeLine key={gift.product_id} …` / `… testID="cart-basket-gift" />}` with the **Target** block: a
   `Reanimated.View` with `key={gift.product_id}` and `exiting={freeOut}` around the same
   `FreeLine`, whose `key` prop is removed (it moved to the wrapper) and whose other props stay byte for byte.
10. The free-pieces slot (current lines 415-417): replace the three lines with the **Target** block. The `FreeLine` and
    `FreeHint` props stay byte for byte; only the `Reanimated.View` wrappers are new. Do not add `entering` to the
    `FreeLine` wrapper.
11. A cart line's card start (current line 400):
    `<View key={l.product.id} style={[s.card, { padding: 12, gap: 8 }]} testID={"cart-line-" + l.product.id}>` becomes
    two lines: `<LayoutAnimationConfig key={l.product.id} skipExiting>` and
    `<View style={[s.card, { padding: 12, gap: 8 }]} testID={"cart-line-" + l.product.id}>` (the `key` moves to the
    config). Do not re-indent the card's contents.
12. `CartForm`'s return start (current lines 384-385): put the three-line comment above `  return (`, and insert
    `    <LayoutAnimationConfig skipEntering skipExiting>` between `  return (` and `    <View style={{ gap: 12 }}>`. Do
    not re-indent the form's contents.
13. Right after plan 018's line `const FLIGHT_MS = duration.screen;`, insert a blank line, the four-line comment and the
    two constants `freeOut` and `hintIn`, exactly as in **Target**.
14. After line 20 (`import { useAnimatedValue } from "./animation";`) insert the two import lines of **Target**
    (`Reanimated, { FadeIn, FadeOut, LayoutAnimationConfig, ReduceMotion }` from `react-native-reanimated`, and
    `KIT_EASE_OUT` from `./easing`).
15. Leave the `Easing` import (line 8) in place: it is still used by the `y` arc (`Easing.bezier(0.3, -0.45, 0.4, 1)`).
    Run lint; if it reports nothing about `Easing`, nothing else is needed.

## Boundaries

- Do NOT edit anything under `packages/naturecare-ui/` (`CountStepper.tsx`, `FreeOffer.tsx`, `motion.ts`,
  `index.ts`): no new exports, no change to `FreeLine`'s arrival or `FreeHint`.
- Do NOT undo or re-edit anything plan 018 changed in `PrivateSale.tsx` (header, `FLIGHT_MS`, the card press,
  `CartButton`, `Flight`, `drop`).
- Do NOT touch: `GiftListIn` (`PrivateSale.tsx:523-534`: already `ease.out`; its 200ms is an arrival that no token
  names, so it stays), `PrivateCard`'s 400ms leave (`:683-687`, documented in the file header as the references'
  "400 ms exit"), its landing's 520ms, `y` curve and spring, `drop`'s `LayoutAnimation`, `PlusTab`'s springs
  (`:825`, `:835-836`), `BasketBlocked`, `BasketBar`, `SaleBasketGift`, `OrderOfferReached`/`Next`, or any other line of
  the cart.
- Do NOT add an `entering` to the `FreeLine` wrappers, a `layout` transition to any sibling, or any movement to the
  slot: the fade is opacity only. Do NOT gate the fades on `motion` and do NOT drop `.reduceMotion(ReduceMotion.Never)`:
  they play under reduced motion too.
- In `EditItems.tsx`, do NOT touch `fadeIn`/`fadeOut`/`glide` (lines 22-24) or any other animation in the edit sheet;
  do NOT change `Stepper`'s props, its accessibility labels («زيادة …», «إنقاص …», «الكمية N»), roles, disabled states,
  the 44pt boxes, the 22 radius, `colors.soft`, the 40% disabled opacity, the 18pt icons, the gap of 6, or the figure's
  text style. No overshoot on the stepper (no spring, no `ease.pop`).
- Do NOT change any `testID`, accessibility label or hint, or any Arabic copy.
- Do NOT move kit components or `PrivateSale.tsx`'s existing core-`Animated` code to Reanimated; the only Reanimated
  code added is the outer wrappers and `LayoutAnimationConfig`.
- Do NOT add dependencies (`react-native-reanimated` 4.7.1 is already in `apps/captain/package.json`). Do NOT add or
  change tests under `tests/**` (Probity-guarded) or under `apps/captain/tests/`: this plan needs none.
- If any quoted "current" code does not match what you find (drift since 690ad267, other than plan 018's own edits),
  STOP and report instead of improvising.

## Verification

- **Mechanical** (each must exit 0 with no new errors or warnings):
  - `cd apps/captain && npm run -s typecheck && npm run -s lint && npm test`
  - The captain web journey, which presses the order edit sheet's stepper by its label («زيادة مجموعة العناية
    اليومية», `apps/captain/tests/browser.cjs:2056`, under `reducedMotion: "reduce"`, so it takes the reduced press path).
    It never reaches the cart's free slot (no free offer or basket tier in its fixtures), and the «زيادة/إنقاص» presses
    at `:1153-1170` belong to the stock invoice form (`StockInvoices.tsx`), not to this `Stepper`:
    `cd apps/captain && npm run export:web && PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium npm run test:browser`
    — the whole suite passes. It is long; if it cannot run here, say so.
  - The free-offer journeys (not part of CI), which press the `Stepper` in the order edit sheet
    (`free-offers-shots.cjs:246-256`) and in the cart (`:284`, `:302-304`), and assert the basket gift is detached after
    removal (`:330`, which must still pass with the 200ms fade: Playwright's `waitFor` waits it out). Run both phases with
    motion on (`390`) and off (`reduced`), after the `export:web` above:
    `cd apps/captain && PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium node tests/free-offers-shots.cjs 5 /tmp/fo5 390 reduced`
    and the same with `6 /tmp/fo6 390 reduced`. Each must end with `free offers phase N shots: all variants passed`.
    Look at `/tmp/fo5/390/free-5-390-07-sale-cart-free-arrives.png` and
    `/tmp/fo5/reduced/free-5-reduced-07-sale-cart-free-arrives.png` (taken a little over 120ms after the «+», when the
    hint's ease-out fade is nearly done): the free line is there and the hint is at most a faint trace over it, never a
    second solid box and never an empty slot.
  - No kit file changes, so the customer and marketer suites and the console browser tests need not run.
- **Feel check**: run the captain app (an Android dev build with `npm run android` if one is at hand, otherwise
  `npm run web` in `apps/captain`) in Arabic, signed in to a test captain with private sale, with a 1+1 offer on a
  product and a basket-gift tier in the catalogue. Add the 1+1 product once, open «السلة», and confirm:
  - Opening the cart: the hint «أضف قطعة…» is simply there; nothing fades in as the sheet opens.
  - «+» to reach the condition: the hint fades out where it was while the free line rises in with its gift pop and gold
    wash, as before. «−» back below: the free line fades out in place (about a fifth of a second) and the hint fades in
    in the same slot; the slot never flashes empty and never shows two solid boxes. The rows below may move up at once
    (no layout glide is added); report it if that reads as a jump, but do not add one in this plan.
  - Pick a basket gift, then remove it («إزالة الهدية»): it fades out in place; pick another: the old one fades while the new
    one arrives. Lower the cart below the tier: the gift fades out and the dropped-gift note (`cart-basket-gift-dropped`, in warning colour) appears at once.
  - Take a whole line to 0 with «−», and close the cart with a free line showing: the card and the sheet go with no
    half-faded free line left behind on screen for a frame. Check this one on a device: on the web preview Reanimated
    ignores `skipExiting`, so a 200ms ghost there is expected and not a failure of this plan.
  - Stepper, cart and the order edit sheet («تعديل المنتجات»): press and hold «+»: the round button sits at 95% under
    the finger; release: it returns with no bounce. Tap: the figure ticks up from below (on «+») or down from above (on
    «−») and settles at once. Tap ten times fast: every tap counts, each dip starts from where the button is, the
    figure always reads the latest count, and nothing jitters or lags behind the finger.
  - Slow motion: core `Animated` on the native driver does not follow Android's "Animator duration scale" (and on the
    web it runs in JavaScript, which the DevTools Animations panel does not slow); Reanimated's web layout animations
    are CSS animations, which that panel can slow, but do not rely on either. Temporarily multiply
    locally (`duration.exit * 10`, `duration.feedback * 10` in `freeOut`/`hintIn`; `duration.press * 10` and
    `duration.feedback * 10` in the stepper) to watch: the free line's opacity eases out from 1 to 0 with no movement;
    the hint fades in on the same curve; the button's dip is eased with no overshoot; the tick moves the figure 7px and
    lands at full opacity. Revert before committing. Or record the screen at 60fps and step frames: the line's fade is
    about 12 frames, the hint's about 11, the dip about 7, the release about 11, the tick about 7.
  - Reduced motion: turn on the app's own reduce-motion setting (or the system's Remove animations / Reduce Motion).
    «−» below the condition: the free line fades out and the hint fades in, with no movement at all; «+» back: the
    hint fades out over a free line that is simply there (no rise, no pop: the kit's reduced arrival). The basket gift
    fades out on removal. Opening the cart still fades nothing in. TalkBack/VoiceOver still announces the free line's
    message. The stepper button sits at 95% while held and 100% after, with no tween; the figure changes with no tick.
  - RTL: «+» is on the right of the stepper and «−» on the left, as before; the free line's message pill still slides
    in from the right (kit, unchanged); the fades do not shift anything sideways.
  - CT-6: deliver the first private sale: the «طلباتي الخاصة» section slides down and fades in as before, a little
    quicker (280ms, about 17 frames). The new order still jumps from the cart along a visible arc and settles with its bounce; it must not look
    like it slides sideways first and then drops. If it does, revert only the `x` easing to `ease.out` and report.
  - If no Android or iPhone build is at hand, report that the native feel (layout-animation fades, press dip, tick,
    and the skipped exits on card removal) was not checked on a device.
- **Done when**: `easing.ts` exports `KIT_EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1)`; in `PrivateSale.tsx` the cart's
  `FreeLine` is wrapped in a `Reanimated.View` with `exiting={freeOut}` and no `entering`, the `FreeHint` in one with
  `entering={hintIn}` and `exiting={freeOut}` (none of them gated on `motion`), the basket gift in one keyed by
  `gift.product_id` with the same exit; `freeOut` is `FadeOut` over `duration.exit` and
  `hintIn` is `FadeIn` over `duration.feedback`, both on `KIT_EASE_OUT` with `ReduceMotion.Never`; each cart line sits
  in `<LayoutAnimationConfig key={l.product.id} skipExiting>` and the form in
  `<LayoutAnimationConfig skipEntering skipExiting>`; `PrivateSection`'s appear is `duration.enter`/`ease.out` and
  `PrivateCard`'s landing uses `ease.inOut` for `x` and `ease.out` for `scale`; in `EditItems.tsx` the `Stepper`'s
  buttons press with `pressTo(press, 0.95, duration.press, !motion)` / `pressTo(press, 1, duration.feedback, !motion)`
  and its figure ticks ±7 → 0 over `duration.press` on `ease.out` (none when `!motion`); no kit file and no test file
  changed; and the captain typecheck, lint and tests pass.
