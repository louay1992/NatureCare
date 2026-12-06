// The filters a captain's list has on, as chips that remove themselves (`FilterChips` from @naturecare/ui), and the
// filters button's spoken name with how many are on (`CountBadge` draws the number). The same experience as the
// marketer's «طلباتي» (owner's decision, 6 December 2026). A chip shows a filter's value («اليوم», «سامر»); screen
// readers hear what pressing it does («إزالة فلتر الكابتن: سامر»). Primary tabs, the search field and the sort are not
// filters here: they stay visible as they are, and «مسح الكل» never touches them.
import { ledgerKindChoices } from "./operations34.ts";
import { peerPeriod, peerStatus, type PeerFilters } from "./peer-transfers.ts";

export type ActiveFilter<K extends string = string> = { key: K; label: string; spoken: string };

const chip = <K extends string>(key: K, name: string, label: string): ActiveFilter<K> => ({ key, label, spoken: `إزالة فلتر ${name}: ${label}` });

/** «تصفية»، «تصفية، فلتر واحد مفعّل»، «… فلتران مفعّلان»، «… 3 فلاتر مفعّلة»، «… 11 فلتراً مفعّلاً». */
export function filtersButtonLabel(active: number, name = "تصفية") {
  const n = Math.max(0, Math.round(Number(active) || 0));
  if (!n) return name;
  if (n === 1) return `${name}، فلتر واحد مفعّل`;
  if (n === 2) return `${name}، فلتران مفعّلان`;
  const tail = n % 100;
  return `${name}، ${n} ${tail >= 3 && tail <= 10 ? "فلاتر مفعّلة" : "فلتراً مفعّلاً"}`;
}

// ───────── Peer operations («عمليات بين الكباتن») ─────────
export type PeerPeriodChoice = "all" | "today" | "week" | "month";
export type PeerFilterKey = "status" | "period" | "captain";
const periodNames: Record<Exclude<PeerPeriodChoice, "all">, string> = { today: "اليوم", week: "آخر 7 أيام", month: "هذا الشهر" };
const day = (key: string) => key.replaceAll("-", "/");

/** The sheet's period choice that gives these dates today; «custom» when none does (it was applied on another day). */
export function peerPeriodOf(filters: Pick<PeerFilters, "from" | "to">, today: string): PeerPeriodChoice | "custom" {
  if (!filters.from && !filters.to) return "all";
  const found = (Object.keys(periodNames) as (keyof typeof periodNames)[])
    .find((p) => { const r = peerPeriod(p, today); return r.from === filters.from && r.to === filters.to; });
  return found ?? "custom";
}

function periodLabel(filters: Pick<PeerFilters, "from" | "to">, today: string) {
  const choice = peerPeriodOf(filters, today);
  if (choice !== "all" && choice !== "custom") return periodNames[choice];
  const { from, to } = filters;
  if (from && to) return from === to ? day(from) : `${day(from)} – ${day(to)}`;
  return from ? `من ${day(from)}` : `حتى ${day(to || "")}`;
}

/** The filters chosen in «تصفية العمليات», in the sheet's order: the status, the period, the captain. The kind is the
 *  rail above the list, always in view, so it is not a chip. */
export function activePeerFilters(filters: PeerFilters, captains: readonly { id: string; name: string }[], today: string): ActiveFilter<PeerFilterKey>[] {
  const chips: ActiveFilter<PeerFilterKey>[] = [];
  if (filters.status && filters.status !== "all") chips.push(chip("status", "الحالة", peerStatus[filters.status]?.label ?? "حالة محددة"));
  if (filters.from || filters.to) chips.push(chip("period", "الفترة", periodLabel(filters, today)));
  if (filters.captain_id) chips.push(chip("captain", "الكابتن", captains.find((c) => c.id === filters.captain_id)?.name || "كابتن محدد"));
  return chips;
}

/** One chip's filter gone; «all» clears every filter of the sheet and keeps the kind, as the sheet's own reset does. */
export function clearPeerFilter(filters: PeerFilters, key: PeerFilterKey | "all"): PeerFilters {
  if (key === "all") return { kind: filters.kind || "all", status: "all" };
  const next = { ...filters };
  if (key === "status") next.status = "all";
  if (key === "period") { delete next.from; delete next.to; }
  if (key === "captain") delete next.captain_id;
  return next;
}

// ───────── Day ledger («سجل الحركات اليومية») ─────────
export type LedgerFilters = { kind: string | null; dir: "in" | "out" | null };
export type LedgerFilterKey = "kind" | "direction";

/** The kind and the direction as chips. The kind rail scrolls sideways and the ledger often opens already filtered (from
 *  «حسابي»), so the chosen kind may sit out of view; the chips say it above the list. */
export function activeLedgerFilters(filters: LedgerFilters): ActiveFilter<LedgerFilterKey>[] {
  const chips: ActiveFilter<LedgerFilterKey>[] = [];
  if (filters.kind) chips.push(chip("kind", "النوع", ledgerKindChoices(true).find(([k]) => k === filters.kind)?.[1] ?? "نوع محدد"));
  if (filters.dir) chips.push(chip("direction", "الاتجاه", filters.dir === "in" ? "زيادة العهدة" : "نقص العهدة"));
  return chips;
}

/** One chip's filter gone; «all» clears both. The day, the search and the sort stay as they are. */
export function clearLedgerFilter(filters: LedgerFilters, key: LedgerFilterKey | "all"): LedgerFilters {
  return { kind: key === "direction" ? filters.kind : null, dir: key === "kind" ? filters.dir : null };
}
