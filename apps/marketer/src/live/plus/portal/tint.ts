// The Plus mark in the chosen appearance (owner, 4 December 2026: «نخلي لون اللوغو مطابق للون المظهر المختار»): the
// flower and «PLUS» take the theme's colour as one material; the green themes (ناتشر كير and ليلي) keep the company's
// own greens. The floating mark, its flight and the Plus header all wear the same colours (usePlusRelief).
import { markRelief, type MarkRelief } from "../../../../../../packages/naturecare-ui/src/flower.ts";

const GREEN_THEMES: readonly string[] = ["nature", "night"];

/** The mark's colours for a theme (its name and brand colour). */
export function plusReliefFor(theme: string, brand: string): MarkRelief {
  return markRelief(GREEN_THEMES.includes(theme) ? null : brand, theme === "night");
}
