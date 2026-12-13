// The deputy rate preview (NC355-12): one entry per rate, tied to the latest request for that rate. Asking a rate again
// drops its cached answer until the new one comes; an older answer never overwrites a newer request's, and the slide is
// ready only on an answer of the latest request.
export type RatePreview<T> = { req: number; value?: T; error?: string };
export type RatePreviews<T> = Record<number, RatePreview<T>>;
export type RateShown<T> = { pending: boolean; ready: boolean; value?: T; error?: string };

export function rateRequested<T>(all: RatePreviews<T>, rate: number, req: number): RatePreviews<T> {
  return { ...all, [rate]: { req } };
}

export function rateSettled<T>(all: RatePreviews<T>, rate: number, req: number, outcome: { value: T } | { error: string }): RatePreviews<T> {
  if (all[rate]?.req !== req) return all;
  return { ...all, [rate]: { req, ...outcome } };
}

export function rateShown<T>(all: RatePreviews<T>, rate: number): RateShown<T> {
  const p = all[rate];
  if (!p) return { pending: false, ready: false };
  if (p.error !== undefined) return { pending: false, ready: false, error: p.error };
  if (p.value === undefined) return { pending: true, ready: false };
  return { pending: false, ready: true, value: p.value };
}
