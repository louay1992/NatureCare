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

/** The mode sheet's sentence, honest per item: quick sends no audience or placements (Meta picks them) and no start
 * time (the ad starts once it is approved, so Meta is never said to choose it). Empty when nothing would be lost. */
export function quickModeSentence(form: ModeFields): string {
  const lost = quickModeLoses(form);
  if (!lost.length) return "";
  const picked = lost.filter((item) => item !== "موعد البدء");
  const results = [
    ...(picked.length ? [`Meta بتختار ${joinArabic(picked)} تلقائياً`] : []),
    ...(picked.length < lost.length ? ["الإعلان بيبدأ أول ما ينقبل"] : []),
  ];
  return `اللي حددتِه في ${joinArabic(lost)} ما بينحفظ مع الترويج السريع: ${results.join("، و")}.`;
}
