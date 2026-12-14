// The reads of «حسابي» (NC355-19, NC355-24). They wait while the tab is hidden (`active`), and a change made elsewhere
// (`refreshKey`: a voucher sent or a decision taken in a member's file) reads them again in the same scope, so the old
// figures stay on screen while the new ones come.
import { daysCount } from "../goals/model.ts";

export type Read = { key: string; refresh: number; enabled: boolean };

export function accountReads({ team, period, refreshKey, active, section }: { team: string; period: number; refreshKey: number; active: boolean; section?: "settings" | "finance" | "notices" }) {
  const finance = active && (!section || section === "finance");
  return {
    earnings: { key: `${team}:${period}`, refresh: refreshKey, enabled: finance } satisfies Read,
    notices: { key: "notices", refresh: 0, enabled: active && (!section || section === "notices") } satisfies Read,
    vouchers: { key: team, refresh: refreshKey, enabled: finance } satisfies Read,
  };
}

/** «حسابي»'s earnings heading: the period counted in correct Arabic («7 أيام», «30 يوماً»), not «7 يوماً». */
export const earningsHeading = (period: number) => `أرباحي من الفريق — ${daysCount(period)}`;
