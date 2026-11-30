import { statuses } from "../model.ts";
import type { Notice } from "./activity.ts";

export type NoticeViewMemory = { filter: "all" | "unread" | "read"; kind?: Notice["kind"]; offset: number };
export function noticeStatus(notice: Notice) {
  if (notice.kind !== "order") return undefined;
  return Object.entries(statuses).find(([, label]) => notice.body.trim() === label)?.[0];
}
export function noticeHeading(notice: Notice) {
  return noticeStatus(notice) ? `${notice.body.trim()} · ${notice.title}` : notice.title;
}

export function hasNoticeDestination(notice: Notice) {
  return !!(notice.order_id || notice.pickup_id || notice.kind === "points");
}
