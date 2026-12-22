import { useLayoutEffect, useMemo, useState } from "react";
import { visibleRows } from "../cataloguePages";
import type { Product } from "../model";

// FlashList only needs the rows near the viewport. Keep the complete index for
// search, sorting, carts and totals. Changing column count keeps the same items.
const batch = 72;

/**
 * The rows of a product list, and `scope` (what they answer: the search, the filters) for the effect that takes a new
 * answer to its top.
 *
 * Both change only after a finished render, never inside one. The searches are deferred values, so a key can throw away
 * the render of the rows of the letter before it; FlashList 2.3 changes its own render stack while it renders, and what
 * a thrown-away render left there drew rows that the list on the screen did not have (a TypeError in renderItem, the
 * error screen: Android 13, 22 December 2026). Set from a layout effect, new rows are drawn before the screen is
 * painted, in a render that nothing interrupts, while finding them stays interruptible.
 */
export function useProductRows(items: Product[], columns: number, scope: string) {
  const [window, setWindow] = useState({ scope, limit: batch });
  if (window.scope !== scope) setWindow({ scope, limit: batch });
  const limit = window.scope === scope ? window.limit : batch;
  const next = useMemo(() => ({ rows: visibleRows(items, columns, limit), columns, scope }), [items, columns, limit, scope]);
  const [settled, setSettled] = useState(next);
  useLayoutEffect(() => { setSettled(next); }, [next]); // eslint-disable-line react-hooks/set-state-in-effect -- the second render is the point
  // Another column count is another list (its key), which starts at once from rows of its own shape.
  const shown = settled.columns === columns ? settled : next;
  const more = limit >= items.length ? undefined : () => {
    setWindow((before) => before.scope === scope && before.limit === limit ? { scope, limit: limit + batch } : before);
  };
  return { rows: shown.rows, scope: shown.scope, more };
}
