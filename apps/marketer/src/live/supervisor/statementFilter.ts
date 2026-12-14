import { PAGE, type Rpc } from "./client.ts";
import type { StatementEntry, SupervisorStatement } from "./data";
import { sectionLabel, statementLine } from "./earningsView.ts";

export type StatementFilter = "all" | "in" | "out" | "telecom";

/** Keep the installed client path for «الكل». A missing/failed filtered read must
 * never be substituted with just the matching rows from an unfiltered page. */
export function statementPage(
  all: (before?: number) => Promise<SupervisorStatement>, rpc: Rpc, direction: StatementFilter, before?: number,
) {
  return direction === "all" ? all(before) : rpc<SupervisorStatement>("supervisor_statement_page", {
    p_direction: direction, p_limit: PAGE, p_before: before ?? null,
  });
}

/** A free-form reason or reference may itself mention an amount in Arabic or
 * Latin digits. In private mode show only the section and any actual order id. */
export function statementText(entry: StatementEntry, hidden: boolean) {
  if (entry.telecom) {
    const t = entry.telecom;
    return { title: [t.movement, t.title, t.ref].join(" · "), reason: hidden ? t.state : `${t.state} · \u2066${t.phone}\u2069` };
  }
  const title = statementLine(entry).title;
  if (!hidden) return { title, reason: entry.reason !== title ? entry.reason : null };
  const order = entry.order_no == null ? "" : ` · #${entry.order_no}`;
  return { title: sectionLabel(entry.section) + order, reason: null };
}
