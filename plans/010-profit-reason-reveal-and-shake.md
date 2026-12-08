# 010 — Reveal the profit's reason line and shake the field once when the amount becomes invalid

- **Status**: DONE (implemented in this branch; native feel not yet checked on a device)
- **Commit**: 2a82548
- **Severity**: LOW
- **Category**: Missed opportunities (state indication, feedback)
- **Estimated scope**: 1 file (`apps/marketer/src/live/storefront/PriceCard.tsx`), ~25 lines

## Problem

When the typed profit goes over the cap, the reason appears in one frame and pushes the card down; the clamp note does
the same. The field itself only changes colour:

```tsx
// PriceCard.tsx:87-88 — current
{!!problem && <Txt kind="small" tone="danger" accessibilityRole="alert" … testID="profit-problem" …>{problem}</Txt>}
{!!note && !hideAmounts && <Txt kind="caption" tone="warning" testID="profit-clamped" …>{note}</Txt>}
```

## Target

- Both lines enter through the app's `StateReveal` (`apps/marketer/src/design/StateReveal.tsx`: opacity 0→1 and
  translateY 8→0 over the reveal duration), keyed by their text, as the «ساعدني» panel already does.
- The profit box shakes once on the change from valid to invalid only (never on each key while it stays invalid):
  `translateX` through `-3, 3, -2, 2, 0`, each step `withTiming(…, { duration: 45 })`.
- Reduced motion: no shake; StateReveal already lands at once.

## Repo conventions to follow

- Exemplar: the helper panel `{helping && <StateReveal>…</StateReveal>}` in the same file; the download button's shake
  in `packages/naturecare-ui/src/DownloadButton.tsx`.

## Steps

1. Wrap each line in `<StateReveal stateKey={problem}>` / `<StateReveal stateKey={note}>`.
2. In `ProfitBox`, keep the last `invalid` in a ref; when it turns true, run the shake on a shared value applied to the
   box's `translateX`.

## Boundaries

- Do NOT change the messages, their roles or the field's colours.

## Verification

- **Mechanical**: typecheck, lint, unit tests and the product-details web journey (the over-cap step) pass.
- **Feel check**: type 946 over a 945 cap — the reason slides in and the field shakes once; type another digit — no
  second shake; fix the amount — the line goes. Reduce Motion: no shake.
- **Done when**: the reason never appears in a single frame and the shake fires only on the valid→invalid change.
