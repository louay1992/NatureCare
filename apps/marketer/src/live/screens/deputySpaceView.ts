// How «مساحة نائبة المشرفة» reads (tests/deputy-space.test.ts). The server gives every date, rate and amount
// (marketer_deputy_space, 20261214021800); these only put them into words. `at` formats a server time in Damascus.

export const closedBecause: Record<string, string> = {
  cancelled: "ألغتها المشرفة قبل بدئها", removed: "أنهتها المشرفة", transferred: "انتهت بانتقالكِ إلى فريق آخر", suspended: "انتهت بإيقاف العضوية",
};

/** A rate change waiting for its time: the new rate and its moment, and the current rate on the orders before it. */
export function nextLine(next: { rate: number; effective_at: string }, post: { rate: number }, at: (iso: string) => string): string {
  return `تتغيّر نسبتكِ إلى ${Number(next.rate)}٪ في ${at(next.effective_at)} للطلبات المنشأة من تلك اللحظة، وتبقى ${Number(post.rate)}٪ على ما قبلها.`;
}

/** One post as a period: from the moment it took effect to the moment it ended, or still running. */
export function periodLine(p: { started_at: string; ended_at: string | null }, at: (iso: string) => string): string {
  return p.ended_at ? `من ${at(p.started_at)} إلى ${at(p.ended_at)}` : `منذ ${at(p.started_at)} حتى الآن`;
}

/** The rates a post went through, in order; a change cancelled before its time never applied. */
export function ratesLine(rates: { kind: string; rate: number; state: string }[]): string {
  return rates.filter((r) => r.state !== "cancelled").map((r) => `${Number(r.rate)}٪`).join(" ثم ");
}

/** How a post ended, with the supervisor's reason when she gave one. */
export function periodEnd(p: { close_reason: string | null; close_note: string | null }): string {
  if (!p.close_reason) return "";
  const why = closedBecause[p.close_reason] ?? "انتهت";
  return p.close_note ? `${why} · السبب: ${p.close_note}` : why;
}
