import { daysCount } from "../goals/model.ts";

export type Read = { key: string; refresh: number; enabled: boolean };

// The statement is personal. Earnings and gifts have different team scopes:
// changing the period never reloads the gift register.
export function accountReads({ team, period, refreshKey, active, section }: {
  team: string; period: number; refreshKey: number; active: boolean; section: "settings" | "finance" | "rewards";
}) {
  return {
    earnings: { key: `${team}:${period}`, refresh: refreshKey, enabled: active && section === "finance" } satisfies Read,
    vouchers: { key: team, refresh: refreshKey, enabled: active && section === "rewards" } satisfies Read,
  };
}

export const earningsHeading = (period: number) => `أرباحي من الفريق — ${daysCount(period)}`;
