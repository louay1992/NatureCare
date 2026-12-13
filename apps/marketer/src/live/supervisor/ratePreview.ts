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

/**
 * The preview's money lines (NC355-62): what the rate would have taken on the gross supervision of the last 30 days, as an
 * estimate. A deputy appointed lately may have received nothing yet, so no line says she took it.
 */
export function deputyEstimateLines(p: { rate: number | string; last_30_days_share: number; current_rate?: number | string;
  last_30_days_current_share?: number }): { label: string; value: number }[] {
  if (p.current_rate == null) return [{ label: `بنسبة ${Number(p.rate)}% كانت ستأخذ`, value: p.last_30_days_share }];
  return [
    { label: `بالنسبة الجديدة ${Number(p.rate)}% كانت ستأخذ`, value: p.last_30_days_share },
    { label: `وبالنسبة الحالية ${Number(p.current_rate)}% كانت ستأخذ`, value: p.last_30_days_current_share ?? 0 },
  ];
}

/**
 * The sentence under a deputy preview. On a promotion it names who receives the share and from which team's orders; on a
 * rate change the current rate, «تسري» and the paragraph above already say everything, so it adds nothing. The server's
 * own message repeated the time in another format and the rate with two decimals («20.00%»).
 */
export function deputyPreviewNote(p: { name: string; team: string; rate: number | string; current_rate?: number | string }): string | null {
  if (p.current_rate != null) return null;
  return `${Number(p.rate)}% من حصتكِ في الإشراف تذهب إلى ${p.name}، من كل طلب لفريق ${p.team.replace(/^فريق\s+/, "")} يُنشأ بعد سريانها.`;
}
