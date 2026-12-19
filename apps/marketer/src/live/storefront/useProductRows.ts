import { useMemo, useState } from "react";
import { visibleRows } from "../cataloguePages";
import type { Product } from "../model";

// FlashList only needs the rows near the viewport. Keep the complete index for
// search, sorting, carts and totals. Changing column count keeps the same items.
const batch = 72;
export function useProductRows(items: Product[], columns: number, scope: string) {
  const [window, setWindow] = useState({ scope, limit: batch });
  if (window.scope !== scope) setWindow({ scope, limit: batch });
  const limit = window.scope === scope ? window.limit : batch;
  const rows = useMemo(() => visibleRows(items, columns, limit), [items, columns, limit]);
  const more = limit >= items.length ? undefined : () => {
    setWindow((before) => before.scope === scope && before.limit === limit ? { scope, limit: limit + batch } : before);
  };
  return { rows, more };
}
