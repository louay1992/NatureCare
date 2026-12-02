// Small Arabic wording shared by the pending-changes bar, the offline banner and the order edit review.

// The count wording and the change shape are shared with the captain app (packages/naturecare-ui/src/draft.ts).
export { changesCount, type Change } from "../../../../../packages/naturecare-ui/src/draft.ts";

/** How long ago the saved copy was taken: «الآن»، «قبل دقيقة»، «قبل 5 دقائق»، «قبل ساعتين»، «أمس»، «قبل 4 أيام». */
export function sinceLabel(at: number, now: number) {
  const minutes = Math.max(0, Math.floor((now - at) / 60_000));
  if (minutes < 1) return "الآن";
  if (minutes === 1) return "قبل دقيقة";
  if (minutes === 2) return "قبل دقيقتين";
  if (minutes < 60) return minutes <= 10 ? `قبل ${minutes} دقائق` : `قبل ${minutes} دقيقة`;
  const hours = Math.floor(minutes / 60);
  if (hours === 1) return "قبل ساعة";
  if (hours === 2) return "قبل ساعتين";
  if (hours < 24) return hours <= 10 ? `قبل ${hours} ساعات` : `قبل ${hours} ساعة`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "أمس";
  if (days === 2) return "قبل يومين";
  return days <= 10 ? `قبل ${days} أيام` : `قبل ${days} يوماً`;
}

