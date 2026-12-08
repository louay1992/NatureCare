# 007 — Make paging in the viewer follow the finger and slide

- **Status**: DONE (implemented in this branch; native feel not yet checked on a device)
- **Commit**: 2a82548
- **Severity**: MEDIUM
- **Category**: Missed opportunities (spatial consistency)
- **Estimated scope**: 1 file (`apps/marketer/src/live/storefront/Gallery.tsx`), ~60 lines

## Problem

In the full-screen viewer a sideways swipe on a picture changes the media only after the finger lifts, and the new
media replaces the old one in place with no movement (`Viewing` is keyed by its URL):

```tsx
// Gallery.tsx:115 — current (Zoomable, PanResponder release)
if (!flat && start.current.scale === 1 && Math.abs(g.dx) > 55 && Math.abs(g.dx) > Math.abs(g.dy)) {
  slide(g.dx > 0 ? 1 : -1);
}
// Gallery.tsx:470 — current
const go = (step: number) => setIndex((at) => Math.max(0, Math.min(media.length - 1, at + step)));
```

## Target

- At zoom 1× a horizontal drag moves the picture with the finger (`page = translationX`); at the first or the last
  media it resists (`translationX * 0.35`).
- Release commits when `|translationX| > 30%` of the screen width or `|velocityX| > 500`: the picture slides out the
  way it was going to `±screen.width` (180 ms, `Easing.bezier(0.23, 1, 0.32, 1)`), the index changes, the next media
  starts at `∓screen.width` and slides to 0 (220 ms, same curve). Otherwise it springs back:
  `withSpring(0, { duration: 400, dampingRatio: 0.8, velocity: velocityX })`.
- Direction (RTL, as the card deck): a drag to the right brings the next media; «الوسيط التالي» and «الوسيط السابق»
  and the kind tabs run the same slide (next leaves to the right and enters from the left).
- Reduced motion: no slide; the media changes with a 160 ms cross-fade (the existing `body` opacity).

## Repo conventions to follow

- Gesture Handler 3.3 hooks with Reanimated shared values (see plan 006); the deck's own direction rule is in
  `packages/naturecare-ui/src/deck.ts` (drag right = next).
- Exemplar of a settle curve: `SETTLE` in `packages/naturecare-ui/src/SwipeDeck.tsx` (260 ms ease-out).

## Steps

1. In `MediaViewer`, add `const page = useSharedValue(0)` and add `translateX: page.get()` to the media's style.
2. Replace `go(step)` with a `turn(step)` that animates `page` out, switches the index on the JS thread
   (`scheduleOnRN`), sets `page` to the opposite side and animates it in. Clamp at the ends (no animation).
3. Pass `page` and `turn` to the picture's gesture (plan 008) so a horizontal pan at 1× writes `page` and commits with
   `turn`.
4. Point the nav buttons and the kind tabs at `turn` (tabs jump: direction = sign of the index difference).

## Boundaries

- Do NOT render neighbouring media during the drag (out of scope; the slide carries the direction).
- Do NOT change the 360° view's own horizontal drag or the panorama's.
- If the code no longer matches, STOP and report.

## Verification

- **Mechanical**: typecheck, lint, unit tests and the product-details web journey pass.
- **Feel check** (device): drag a picture sideways — it follows; release past a third — it slides out and the next one
  slides in from the other side; a short drag springs back; at the last picture it resists. Tap «الوسيط التالي» —
  same slide. Reduce Motion: a fade.
- **Done when**: no media change in the viewer is instant except under Reduce Motion.
