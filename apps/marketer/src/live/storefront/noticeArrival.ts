type NoticeIdentity = { id: string; read_at: string | null };

// Hydration, a reread and a read-state change are not a new notification.
export function noticeArrival(previous: ReadonlySet<string> | undefined, notices: NoticeIdentity[]) {
  const fresh = previous !== undefined && notices.some((notice) => !notice.read_at && !previous.has(notice.id));
  const seen = new Set(previous);
  notices.forEach((notice) => seen.add(notice.id));
  return { fresh, seen };
}
