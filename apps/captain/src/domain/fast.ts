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
