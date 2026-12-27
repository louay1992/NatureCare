// NatureCare Plus: where the screen opens, and what it remembers. Pure, no React (tests/plus.test.ts).
//
// - Plus remembers «مكافآتي», «أهدافي» and «استثماري». «إعلاناتي» opens its own screen and leaves this place intact.
//   Five secondary sections sit under «مكافآتي»: the store, level, vouchers, claims and points history.
// - The last place she chose herself (a tab or a section tapped) is kept per account on this phone (the vault key holds
//   the account, so another account never reads it, and logout removes it). A place a link chose for her (a
//   notification, «رتبتي», a celebration, a redeem landing on «استبدالاتي») is shown, never remembered.
// - An explicit destination always wins over the remembered place.
import type { GoalSource } from "../goals/goalViews.ts";
import { activityLink, type ActivityLink } from "./unified/activities.ts";
import { CLUB_TIER_NOTICE } from "../storefront/notificationDestination.ts";

export type PlusTab = "rewards" | "goals" | "invest";
export type RewardsSection = "store" | "next" | "level" | "vouchers" | "claims" | "history";
export const PLUS_TABS: readonly PlusTab[] = ["rewards", "goals", "invest"];
export const REWARD_SECTIONS: readonly RewardsSection[] = ["store", "next", "level", "vouchers", "claims", "history"];
export type PlusPlace = { tab: PlusTab; section: RewardsSection };
export const DEFAULT_PLACE: PlusPlace = { tab: "rewards", section: "store" };

/** Where a link sends her inside Plus. `celebrate`: the tier a push asks to celebrate on «مستواي» (still owed or not,
 * the phone's memory decides). `claimNo`: the reward request a notice is about, whose journey opens once it is in her
 * list. */
export type PlusTarget = { tab: "goals"; source?: GoalSource; goalId?: string } | { tab: "invest" } | { tab: "rewards"; section?: RewardsSection; event?:ActivityLink; claimNo?: number; celebrate?: number };
/** A destination opened at `at`: a new `at` re-applies it while Plus is already open. */
export type PlusFocus = PlusTarget & { at: number };

/** The vault key of the remembered place: per account, so switching accounts never shares it. */
export const plusPlaceKey = (owner: string) => "plus.place." + owner;

const isTab = (value: unknown): value is PlusTab => typeof value === "string" && (PLUS_TABS as readonly string[]).includes(value);
const isSection = (value: unknown): value is RewardsSection => typeof value === "string" && (REWARD_SECTIONS as readonly string[]).includes(value);

/** The remembered place as stored, or null when nothing usable is there (an older or damaged value). */
export function readPlace(raw: unknown): PlusPlace | null {
  if (!raw || typeof raw !== "object") return null;
  const { tab: savedTab, section } = raw as Record<string, unknown>;
  // The earlier Ads landing could be remembered. Return to the saved rewards section after upgrading.
  const tab = savedTab === "ads" ? DEFAULT_PLACE.tab : savedTab;
  if (!isTab(tab)) return null;
  return { tab, section: isSection(section) ? section : DEFAULT_PLACE.section };
}

/** The place a destination opens, keeping the section she last used where the destination names none. */
export function focusPlace(focus: PlusTarget, current: PlusPlace | null = null): PlusPlace {
  const section = current?.section ?? DEFAULT_PLACE.section;
  if (focus.tab !== "rewards") return { tab: focus.tab, section };
  return { tab: "rewards", section: focus.section ?? "store" };
}

/** Where Plus opens: the explicit destination first, then the place she last chose, then «مكافآتي» › the store. */
export function openingPlace(focus: PlusTarget | null | undefined, saved: PlusPlace | null): PlusPlace {
  if (focus) return focusPlace(focus, saved);
  return saved ?? DEFAULT_PLACE;
}

const claimNotices = ["استبدال النقاط", "تحديث طلب الجائزة", "مبارك إنجاز التحدي"];
const voucherNotices = ["حصلتِ على قسيمة", "استُخدمت قسيمتك", "أُلغيت قسيمة", "مُدّدت صلاحية قسيمتك"];
const storeNotices = ["استفيدي من نقاطك", "عادت جائزتك المفضلة"];

/** Where an in-app points notice opens Plus, from the titles the server writes (club migrations): the new level on
 * «مستواي», a reward request on «استبدالاتي» (its journey when the notice names its number), vouchers on «قسائمي», an
 * admin adjustment on the history and expiring points or a favourite back in stock on the store. Anything else opens
 * where she last was (no destination). */
export function noticePlace(notice: { kind: string; title: string; plus_activity?:string|null; plus_campaign?:string|null }): PlusTarget | null {
  if (notice.kind !== "points") return null;
  const event=activityLink(notice);
  if(event)return {tab:"rewards",event};
  const title = notice.title.trim();
  if (title === CLUB_TIER_NOTICE) return { tab: "rewards", section: "level" };
  const claim = /^تحديث جائزتك #([1-9][0-9]{0,8})$/.exec(title);
  if (claim) return { tab: "rewards", section: "claims", claimNo: Number(claim[1]) };
  if (claimNotices.includes(title)) return { tab: "rewards", section: "claims" };
  if (voucherNotices.includes(title)) return { tab: "rewards", section: "vouchers" };
  if (title === "تعديل على نقاطك") return { tab: "rewards", section: "history" };
  if (storeNotices.includes(title)) return { tab: "rewards", section: "store" };
  return null;
}
