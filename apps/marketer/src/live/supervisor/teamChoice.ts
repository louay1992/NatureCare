import type { SupervisorTeam } from "./data.ts";

/** Segmented shares its track equally. Long names would become wrapping chips in a pinned header,
 * taking space away from the screen. In that case the full names belong in a scrolling sheet. */
export function teamChoice(teams: readonly Pick<SupervisorTeam, "name">[], width: number, scale: number) {
  if (teams.length < 2) return "none";
  if (teams.length > 3 || scale >= 1.25) return "sheet";
  const labelWidth = (width - 8) / teams.length - 12;
  return teams.some(({ name }) => name.length > 15 || name.length * 8 * scale > labelWidth) ? "sheet" : "track";
}
