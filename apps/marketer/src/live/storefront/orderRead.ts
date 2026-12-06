/** The last answer of one order read (the order's follow-up or its revisions), as the hook stored it. */
export type OrderReadState<T> = { order: { id: string }; revision: number; retry: number; value: T | null; failed: boolean };

/**
 * What an order read paints now. Its own answer; or, while the same order reloads after a refresh (the list hands over
 * a new object for it, or the pull to refresh raises the revision), its last answer, so a warning or a delivery window
 * never flickers out and back in. Never another order's answer (FlashList recycles cells), and never across a retry the
 * marketer asked for: that one shows it loading afresh.
 */
export function orderReadView<T>(state: OrderReadState<T> | undefined,
  request: { order: { id: string }; revision: number; retry: number; enabled: boolean }) {
  if (!request.enabled) return { value: null, failed: false, loading: false };
  if (!state || state.order.id !== request.order.id || state.retry !== request.retry) return { value: null, failed: false, loading: true };
  return { value: state.value, failed: state.failed, loading: false };
}
