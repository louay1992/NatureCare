# 012 — Roll «ربحك الكلي (تقدير)» like the prices above it

- **Status**: DONE (implemented in this branch; native feel not yet checked on a device)
- **Commit**: 2a82548
- **Severity**: LOW
- **Category**: Cohesion
- **Estimated scope**: 1 file (`apps/marketer/src/live/storefront/PriceCard.tsx`), ~5 lines

## Problem

The customer's price and the action bar's total roll with the kit's `PumpCounter` (`pace="brisk"`), but her own total
profit under the card changes in one frame as plain text:

```tsx
// PriceCard.tsx:121 — current
<Txt kind="small" tone="success" style={styles.bold} testID="profit-total">{hideAmounts ? "••••" : formatMoney((equation.profit ?? 0) * qty)}</Txt>
```

## Target

- `PumpCounter value={(equation.profit ?? 0) * qty} color={colors.success} size={15} pace="brisk" hidden={hideAmounts}
  testID="profit-total"` (the kit's counter already honours Reduce Motion and the text size).

## Repo conventions to follow

- Exemplar: `ActionTotal` in `apps/marketer/src/live/screens/Product.tsx` (`PumpCounter … pace="brisk"`).

## Steps

1. Import `PumpCounter` from `@naturecare/ui` and replace the `Txt`.

## Boundaries

- Do NOT change the label or the estimate's rule.

## Verification

- **Mechanical**: typecheck, lint, unit tests and the product-details web journey pass.
- **Feel check**: change the profit or the quantity — her total rolls with the customer's price, briskly, and lands.
- **Done when**: every money figure in the price card moves the same way.
