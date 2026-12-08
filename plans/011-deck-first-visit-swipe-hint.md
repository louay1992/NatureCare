# 011 — Nudge the picture deck once on the first visit to show it can be swiped

- **Status**: DONE (implemented in this branch; native feel not yet checked on a device)
- **Commit**: 2a82548
- **Severity**: LOW
- **Category**: Missed opportunities (explanation, first use)
- **Estimated scope**: 2 files (`packages/naturecare-ui/src/SwipeDeck.tsx`, `apps/marketer/src/live/storefront/Gallery.tsx`), ~25 lines

## Problem

The product's pictures are a swipe-cards deck, but nothing shows that they move; only a screen reader hears the hint.

## Target

- Once per app session, on the first product with more than one picture: 600 ms after the deck lays out, the front card
  moves a small step toward the next picture (a 14 dp drag) and returns, so the next card peeks out behind it:
  `position` → `index + 14 / (cardWidth * DECK_THROW)` in 340 ms `Easing.bezier(0.77, 0, 0.175, 1)`, then back with
  `withSpring(index, { duration: 400, dampingRatio: 0.8 })`.
- Her touch cancels it at once (the drag catches the card where it is). It never repeats in the session.
- Reduced motion: no nudge.

## Repo conventions to follow

- The deck's single fractional `position` already poses every card (`deckPose`); the panorama's once-per-session hint
  (`panoramaHinted` in `apps/marketer/src/live/storefront/Panorama.tsx`) is the exemplar for the session flag.

## Steps

1. Add an optional `nudge?: boolean` prop to `SwipeDeck`; when true, `count > 1`, `cardWidth > 0` and not reduced, run
   the sequence once after 600 ms; `onPanResponderGrant` already cancels `position`'s animation.
2. In `Gallery`, pass `nudge` from a module-level `deckHinted` flag that is set when the nudge is asked for.

## Boundaries

- Do NOT change the deck's drag thresholds or settle curve.

## Verification

- **Mechanical**: typecheck, lint, unit tests and the product-details web journey pass.
- **Feel check**: open a product with several pictures — after a beat the card leans toward the next and settles back;
  open another product — no nudge. Touch during the nudge — the card stays under the finger.
- **Done when**: the nudge plays once per session and never with Reduce Motion.
