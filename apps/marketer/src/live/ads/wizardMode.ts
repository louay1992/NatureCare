// Switching the wizard between quick and advanced (owner item O-4). Quick sends no audience, placements or start time
// (Wizard.toPayload), so going from advanced to quick asks first, naming only what she filled; quick to advanced loses
// nothing and switches at once. Pure, so the node tests read it.

type ModeFields = { mode: "quick" | "advanced"; audience: string; placements: string[]; start_at: string };

/** What quick mode would leave out of the draft, in the order the advanced steps show them. */
export function quickModeLoses(form: ModeFields): string[] {
  const lost: string[] = [];
  if (form.audience.trim()) lost.push("الجمهور");
  if (form.placements.length) lost.push("المواضع");
  if (form.start_at.trim()) lost.push("موعد البدء");
  return lost;
}

export function modeSwitchPlan(form: ModeFields, next: ModeFields["mode"]): "same" | "switch" | "confirm" {
  if (next === form.mode) return "same";
  return next === "quick" && quickModeLoses(form).length ? "confirm" : "switch";
}

/** «الجمهور والمواضع وموعد البدء», for the sheet's sentence. */
export function joinArabic(items: string[]): string {
  return items.join(" و");
}
