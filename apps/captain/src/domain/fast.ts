// A fast delivery in the captain's words: until when he must accept it, set out with it and hand it over, and what it pays. The clock of the
// server decides; the phone only shows it. Pure.
import type { OrderReply } from "../../../../packages/naturecare-ui/src/orderConfirmation";
import { clock } from "./operations34.ts";

export type FastJob = {
  stage?: string; destination?: { lat: number; lng: number; landmark?: string; building?: string; floor?: string };
  id: string; number: number; area: string; pieces: number; phase: string; approval: string; response: OrderReply; required: boolean; reply: string; start: string; due: string; arrived: string | null;
  fee: number; base: number; factor: number; alert: number; urgent: number; travel: number | null; total: number; paid: boolean; prepaid: boolean;
};
export type FastTimes = Pick<FastJob, "phase" | "reply" | "start" | "due">;
/** It waits for his answer. An amount the customer disputes stops it: the server takes no answer then, and nothing is asked of him. */
export const canAnswer = (job: Pick<FastJob, "phase" | "approval">) => job.phase === "offered" && !["dispute", "unknown"].includes(job.approval);
/** The orders that are only offered to him now, in one word that changes with them alone. */
export const offeredIds = (jobs: Pick<FastJob, "id" | "phase">[]) => jobs.filter((job) => job.phase === "offered").map((job) => job.id).sort().join();
/** The server writes his name on an order with the offer itself. It is his work only once he has accepted it. */
export function ownWork<T extends { id: string }>(orders: T[], offered: string): T[] {
  if (!offered) return orders;
  const out = new Set(offered.split(","));
  return orders.filter((order) => !out.has(order.id));
}
/** What he accepted on the ringing card is his at once: the reading that says so may still be on its way. */
export const withAccepted = <T extends Pick<FastJob, "id" | "phase">>(jobs: T[], accepted: string): T[] =>
  accepted ? jobs.map((job) => (job.id === accepted && job.phase === "offered" ? { ...job, phase: "accepted" } : job)) : jobs;
/** The moment that counts now, and what it is for. */
export function deadlineOf(job: FastTimes): { at: string; word: string } | null {
  if (job.phase === "offered") return { at: job.reply, word: "اقبله" };
  if (job.phase === "accepted") return { at: job.start, word: "انطلق به" };
  if (job.phase === "moving") return { at: job.due, word: "سلّمه" };
  return null;
}
/** Seconds left on the server's clock; never below zero. */
export const leftOf = (at: string, now: number, offset: number) => Math.max(0, Math.ceil((Date.parse(at) - now - offset) / 1000));
/** «4:32» within the hour, «1:04:32» beyond it. */
export function timer(left: number) {
  const h = Math.floor(left / 3600), m = Math.floor(left / 60) % 60, s = String(left % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}
/** Green while there is time, amber when it shortens, red at the end: the administration's own two marks. */
export const pressure = (job: Pick<FastJob, "alert" | "urgent">, left: number): "good" | "warn" | "bad" => (left <= job.urgent * 60 ? "bad" : left <= job.alert * 60 ? "warn" : "good");
/** A line of its card: what must be read, and a second piece that stands beside it only where both fit whole. `before`: that piece is read first. */
export type Piece = { must: string; more?: string; before?: boolean };
/** The two lines of the card of an offer, or of a fast order of his. `others`: offers that wait behind this one. */
export function cardWords(job: FastTimes & Pick<FastJob, "area" | "fee" | "base">, left: number, { hidden, others, name }: { hidden: boolean; others: number; name?: string }): { title: Piece; note: Piece } {
  const gap = "\u00a0", end = deadlineOf(job), sum = (n: number) => n.toLocaleString("en-US");
  if (job.phase !== "offered")
    return { title: end && left ? { must: `قبل ${clock(end.at)}`, more: end.word + gap, before: true } : { must: "تأخّر", more: gap + "عن موعده" }, note: name ? { must: name, more: `، ${job.area}` } : { must: job.area } };
  return { title: { must: "عرض سريع", more: `${gap}في ${job.area}` },
    note: others ? { must: `ومعه ${others === 1 ? "عرض آخر" : `${others} عروض أخرى`}` } : hidden ? { must: "أجرتك مضاعفة" } : job.fee > job.base ? { must: `أجرتك ${sum(job.fee)}`, more: `${gap}بدل ${sum(job.base)}` } : { must: `أجرتك ${sum(job.fee)}` } };
}
/** Its line in a list: «سريع، سلّمه قبل 5:20 م». */
export function fastLine(job: FastTimes, now: number, offset = 0) {
  if (job.phase === "late") return "انتهت مهلة السريع";
  if (job.phase === "review") return "سريع، بانتظار قرار الإدارة";
  const end = deadlineOf(job);
  if (!end || job.phase === "offered") return "";
  return leftOf(end.at, now, offset) ? `سريع، ${end.word} قبل ${clock(end.at)}` : "انتهت مهلة السريع";
}
/** What it pays, with the condition it hangs on. */
export function fastPay(job: Pick<FastJob, "phase" | "fee" | "base" | "due">, money: (n: number) => string, hidden?: boolean) {
  const by = clock(job.due);
  if (job.phase === "moving") return hidden ? "أجرتك مضاعفة، وبعده تعود عادية" : `أجرتك ${money(job.fee)}، وبعده ${money(job.base)}`;
  return hidden ? `أجرتك مضاعفة إن سلّمته قبل ${by}` : `أجرتك ${money(job.fee)} إن سلّمته قبل ${by}`;
}
/** Its time ended on the way: the amount goes back to the ordinary one, and nothing is taken before that is put right. */
export const overdue = (job: Pick<FastJob, "phase" | "due">, now: number, offset: number) => job.phase === "moving" && !leftOf(job.due, now, offset);
/** He came in time and nobody answered: he says it once, while the time still runs, and it is kept for the office. */
export function arrival(job: Pick<FastJob, "phase" | "due" | "arrived" | "approval">, now: number, offset: number): { can: boolean; title: string; note: string } | null {
  if (job.phase !== "moving") return null;
  if (job.arrived) return { can: false, title: `سُجّل وصولك ${clock(job.arrived)}`, note: "تراجعه الإدارة، والطلب ما زال معك" };
  if (overdue(job, now, offset) || job.approval === "dispute" || job.approval === "unknown") return null;
  return { can: true, title: "وصلت ولم يرد الزبون", note: `يحفظ حقك إن وصلت قبل ${clock(job.due)}، ويبقى الطلب معك` };
}
export type Won = { minutes: number; extra: number; fee: number };
/** Handed over in time: by how many minutes, and what it added to his pay. */
export function won(job: Pick<FastJob, "phase" | "due" | "fee" | "base">, now: number, offset: number): Won | null {
  const left = job.phase === "moving" ? leftOf(job.due, now, offset) : 0;
  return left ? { minutes: Math.ceil(left / 60), extra: Math.max(0, job.fee - job.base), fee: job.fee } : null;
}
