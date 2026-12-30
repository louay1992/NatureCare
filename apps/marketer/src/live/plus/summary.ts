// The two short cards at the top of «مكافآتي» (owner's brief 1.2 §7). Pure, no React (tests/plus-summary.test.ts).
//
// - «خطوتكِ الأقرب»: one action from her real reward data, the most useful first: a challenge prize waiting to be
//   claimed, her next reward ready to redeem, a voucher with less than a week left, the way to her next reward, a reward
//   she can redeem now, the nearest one she cannot yet. Nothing real to do: no card.
// - «منذ زيارتكِ»: only what happened since her last visit to Plus (points earned, an administration change, a new
//   voucher, a reward request moved on, a new level), newest first, each with its Damascus day. A first visit, or
//   nothing new: no card. Her own new request is not news to her, so it is not listed.
// Money stays masked while amounts are hidden (a cash reward is «رصيد للمحفظة»). Points are not money and stay shown.
import { pointsCount } from "../../design/format.ts";
import type { Programme, Reward } from "../programme.ts";
import { giftAvailable } from "../goals/companyRewards.ts";
import { maskMoney, rewardLabel, rewardStages } from "../storefront/club.ts";
import { programmeDay } from "../storefront/pointsHistory.ts";
import { sortedVouchers, usableStatus, voucherStatus } from "../storefront/vouchers.ts";
import type { RewardsSection } from "./place.ts";

export type StepAction = { type: "review"; reward: string } | { type: "claimGoal"; goal: string } | { type: "section"; section: RewardsSection };
export type NearestStep = { key: string; title: string; body: string; cta: string; action: StepAction };

const DAY = 24 * 3600_000;
const open = (r: Reward) => r.quantity > 0 && r.points > 0 && r.available_now !== false;
const byPoints = (a: Reward, b: Reward) => a.points - b.points || a.id.localeCompare(b.id);

export function nearestStep(data: Programme | null | undefined, now: number, hidden: boolean): NearestStep | null {
  if (!data) return null;
  const name = (r: Reward) => rewardLabel(r.name, r.kind, hidden);
  const prize = (data.goals ?? []).find((g) => giftAvailable(g, now));
  if (prize) {
    return { key: "goal:" + prize.id, title: "جائزة تحدٍّ بانتظاركِ", body: `اكتمل «${maskMoney(prize.title, hidden)}». اطلبي جائزتكِ قبل انتهاء مهلة المطالبة.`,
      cta: "المطالبة بالجائزة", action: { type: "claimGoal", goal: prize.id } };
  }
  const target = data.target && open(data.target) ? data.target : null;
  if (target && data.available >= target.points) {
    return { key: "ready:" + target.id, title: "مكافأتكِ القادمة جاهزة", body: `نقاطكِ تكفي الآن لاستبدال ${name(target)}.`,
      cta: "راجعي الاستبدال", action: { type: "review", reward: target.id } };
  }
  const soon = sortedVouchers(data, now).find((v) => usableStatus(voucherStatus(v, now)) && Date.parse(v.expires_at) - now < 7 * DAY);
  if (soon) {
    const days = Math.max(1, Math.ceil((Date.parse(soon.expires_at) - now) / DAY));
    return { key: "voucher:" + soon.id, title: "قسيمة تنتهي قريباً", body: `${maskMoney(soon.title, hidden)} · ${days === 1 ? "آخر يوم" : days === 2 ? "باقي يومان" : `باقي ${days} أيام`} لاستخدامها.`,
      cta: "عرض قسائمي", action: { type: "section", section: "vouchers" } };
  }
  if (target) {
    return { key: "target:" + target.id, title: "خطوتكِ نحو مكافأتكِ القادمة", body: `باقي ${pointsCount(target.points - data.available)} على ${name(target)}.`,
      cta: "عرض المكافأة", action: { type: "review", reward: target.id } };
  }
  const offers = (data.rewards ?? []).filter(open).sort(byPoints);
  const affordable = offers.find((r) => r.points <= data.available);
  if (affordable) {
    return { key: "now:" + affordable.id, title: "يمكنكِ الاستبدال الآن", body: `${name(affordable)} مقابل ${pointsCount(affordable.points)}.`,
      cta: "عرض المكافأة", action: { type: "review", reward: affordable.id } };
  }
  const nearest = offers[0];
  if (nearest) {
    return { key: "near:" + nearest.id, title: "أقرب مكافأة إليكِ", body: `باقي ${pointsCount(nearest.points - data.available)} على ${name(nearest)}.`,
      cta: "عرض المكافأة", action: { type: "review", reward: nearest.id } };
  }
  return null;
}

export type VisitEvent = { key: string; kind: "points" | "adjust" | "voucher" | "claim" | "level"; at: string; day: string; text: string };

export function sinceVisit(data: Programme | null | undefined, since: number | null, now: number, limit = 4): VisitEvent[] {
  if (!data || since == null) return [];
  const after = (iso: string | null | undefined) => {
    const t = Date.parse(iso ?? "");
    return Number.isFinite(t) && t > since && t <= now + 60_000;
  };
  const events: Omit<VisitEvent, "day">[] = [];
  for (const lot of data.lots ?? []) {
    if (after(lot.earned_at) && lot.earned > 0) events.push({ key: "lot:" + lot.order_id, kind: "points", at: lot.earned_at, text: `+${pointsCount(lot.earned)} من الطلب ${lot.order_no}` });
  }
  for (const a of data.point_adjustments ?? []) {
    if (after(a.created_at) && a.points) events.push({ key: "adj:" + a.id, kind: "adjust", at: a.created_at, text: `${a.points > 0 ? "+" : "−"}${pointsCount(a.points)} تعديل من الإدارة` });
  }
  for (const v of data.vouchers ?? []) {
    if (after(v.issued_at)) events.push({ key: "voucher:" + v.id, kind: "voucher", at: v.issued_at, text: `قسيمة جديدة: ${v.title}` });
  }
  for (const claim of data.claims ?? []) {
    // The latest move of each request after the visit; her own new request («قيد المراجعة») is not news to her.
    const moved = (claim.events ?? []).filter((e) => e.stage !== "pending" && after(e.at)).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
    const label = moved && rewardStages[moved.stage as keyof typeof rewardStages];
    if (moved && label) events.push({ key: "claim:" + claim.id, kind: "claim", at: moved.at, text: `طلب الجائزة #${claim.request_no ?? "—"}: ${label}` });
  }
  const up = data.tier_up;
  const tier = up && after(up.at) ? data.tiers?.find((t) => t.id === up.tier_id) : undefined;
  if (up && tier) events.push({ key: "tier:" + up.id, kind: "level", at: up.at, text: `مستوى جديد: ${tier.title}` });
  return events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, limit).map((e) => ({ ...e, day: programmeDay(e.at, now) }));
}

/** The vault key of her last Plus visit: per account, on this phone only. */
export const plusVisitKey = (owner: string) => "plus.visit." + owner;
/** A stored visit time, or null when nothing usable is there (damaged, or later than now). */
export function readVisit(raw: unknown, now = Date.now()): number | null {
  return typeof raw === "number" && Number.isFinite(raw) && raw > 0 && raw <= now + 60_000 ? raw : null;
}
