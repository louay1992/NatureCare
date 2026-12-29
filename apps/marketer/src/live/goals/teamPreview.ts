// Both sides of a live challenge use the same gallery card. The member sees her contribution and eligibility,
// the sponsor sees which team is taking part. A previous supervisor’s challenge is follow-only.
import type { Meaning } from "@naturecare/ui";
import { formatAmount, formatMoney, formatQty } from "../../design/format.ts";
import { maskMoney } from "../storefront/club.ts";
import {
  challengeAmount, challengeClock, joinBlockedLine, membersLine, myPart, phaseLabel, switchFrom, trackLine, joinedElsewhere, ANOTHER_CHALLENGE,
  type Challenge, type ChallengesPage,
} from "./challenge.ts";
import type { GoalPreview } from "./GoalDeck";
import { teamGoalMeter } from "./goalViews.ts";

/** How each phase is marked; its words come from phaseLabel (joining open while it counts is said as both). */
export const PHASE_MEANING: Record<Challenge["phase"], Meaning> = {
  draft: "info", joining: "info", waiting: "info", running: "info", closing: "attention", settling: "done", done: "info",
};

export const canJoin = (c: Challenge) => c.state === "open" && c.phase === "joining" && !c.mine && !c.joined && c.can_join;

export function teamPreview(page: ChallengesPage, c: Challenge, now: number, hidden: boolean): GoalPreview {
  const sponsor = page.role === "sponsor";
  const previous = sponsor ? undefined : switchFrom(page, c);
  const occupied = !sponsor && !previous && joinedElsewhere(page, c);
  const part = myPart(c);
  const clock = challengeClock(c, now);
  const meaning = PHASE_MEANING[c.phase];
  const currency = c.metric === "sales_value";
  const count = currency ? formatMoney(c.total) : formatQty(c.total);
  const meter = teamGoalMeter(c, hidden);
  const unit = currency ? "قيمة مبيعات الفريق" : c.metric === "product_units" ? "قطع مسلَّمة للفريق" : "طلبات مسلَّمة للفريق";
  const left = Math.max(0, c.target - c.total);
  return {
    // Why she cannot join it (joining closed, or she is in another live challenge), else where it stands now.
    id: c.id, title: maskMoney(c.title, hidden), art: "team", state: previous ? "التبديل متاح" : occupied ? "الانضمام غير متاح" : sponsor ? phaseLabel(c, now) : joinBlockedLine(page, c) ?? phaseLabel(c, now), meaning,
    progress: c.target > 0 ? maskMoney(`${count} من ${challengeAmount(c, c.target)} للفريق`, hidden) : null,
    progressDetail: meter ? { value: currency ? `${formatAmount(c.total)} من ${formatMoney(c.target)}` : `${count} من ${formatQty(c.target)}`, unit } : undefined,
    progressLabel: maskMoney(`مسار الفريق: ${trackLine(c)}`, hidden),
    fraction: c.target > 0 ? c.percent / 100 : null,
    meter,
    remaining: left > 0 ? maskMoney(`بقي ${challengeAmount(c, left)}`, hidden) : undefined,
    context: sponsor ? [c.team, c.mine ? membersLine(c) : "من المشرفة السابقة"].filter(Boolean).join(" · ")
      : occupied ? ANOTHER_CHALLENGE
      : previous ? maskMoney(`تشاركين في «${previous.title}». يمكنكِ الانسحاب منه والانضمام لهذا التحدّي.`, hidden)
      : c.joined && part && c.my && c.my.contribution > 0 ? maskMoney(`مساهمتكِ ${part.contribution}`, hidden) : undefined,
    period: clock?.spoken,
    reward: sponsor || c.joined || previous || canJoin(c) ? maskMoney(`جائزة الفريق ${formatMoney(c.prize)}`, hidden) : undefined,
  };
}
