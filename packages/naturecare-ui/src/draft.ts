// Pending changes, one way for every settings surface in both apps (owner, 2 December 2026: «شريط N تغييرات» in every
// setting and confirmation that needs one). A surface lists the fields she can change; this module compares her draft
// with what is applied, describes each difference in readable Arabic (before → after) and takes one back.
// Pure (no React, no imports), so the apps test it without React Native.

/** One pending change, as the review sheet shows it: «الألوان: ناتشر كير ← ليلي». */
export type Change = { key: string; label: string; before: string; after: string };

/** «تغيير واحد»، «تغييران»، «3 تغييرات»، «11 تغييراً». */
export function changesCount(n: number) {
  if (n === 1) return "تغيير واحد";
  if (n === 2) return "تغييران";
  if (n >= 3 && n <= 10) return `${n} تغييرات`;
  return `${n} تغييراً`;
}

export type DraftField<T> = {
  /** Unique within the surface; by default also the property of T that holds the value. */
  key: string;
  /** What she reads in the review: «حجم النص». */
  label: string;
  /** The value compared. Defaults to `value[key]`. */
  get?: (value: T) => unknown;
  /** Readable Arabic value for before and after: «أكبر». */
  show: (value: T) => string;
  /** How two values compare: "value" (default, deep), "set" (arrays whose order does not matter), or a function. */
  compare?: "value" | "set" | ((a: unknown, b: unknown) => boolean);
  /** Returns the draft with this field taken back to what is applied. Defaults to copying `applied[key]`. */
  undo?: (draft: T, applied: T) => T;
};

/** Deep equality for plain data (strings, numbers, booleans, null, arrays, plain objects). */
export function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const other = b as unknown[];
    return a.length === other.length && a.every((item, i) => sameValue(item, other[i]));
  }
  const left = a as Record<string, unknown>, right = b as Record<string, unknown>;
  // A missing key and an undefined one are the same choice.
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  for (const key of keys) if (!sameValue(left[key], right[key])) return false;
  return true;
}

/** Two arrays hold the same items, whatever their order (turning a choice off and on again is not a change). */
export function sameSet(a: unknown, b: unknown): boolean {
  if (!Array.isArray(a) || !Array.isArray(b)) return sameValue(a, b);
  const rest = [...b];
  for (const item of a) {
    const at = rest.findIndex((other) => sameValue(item, other));
    if (at < 0) return false;
    rest.splice(at, 1);
  }
  return rest.length === 0;
}

const read = <T,>(field: DraftField<T>, value: T) => field.get ? field.get(value) : (value as Record<string, unknown>)[field.key];

export function fieldChanged<T>(field: DraftField<T>, applied: NoInfer<T>, draft: NoInfer<T>) {
  const a = read(field, applied), b = read(field, draft);
  const same = field.compare === "set" ? sameSet : typeof field.compare === "function" ? field.compare : sameValue;
  return !same(a, b);
}

/** Every difference between what is applied and her draft, in the order of `fields`. */
export function draftChanges<T>(applied: NoInfer<T>, draft: NoInfer<T>, fields: DraftField<T>[]): Change[] {
  return fields.filter((field) => fieldChanged(field, applied, draft))
    .map((field) => ({ key: field.key, label: field.label, before: field.show(applied), after: field.show(draft) }));
}

/** Her draft with one change taken back; the other changes stay. An unknown key leaves the draft as it is. */
export function undoChange<T>(draft: NoInfer<T>, applied: NoInfer<T>, fields: DraftField<T>[], key: string): T {
  const field = fields.find((item) => item.key === key);
  if (!field) return draft;
  if (field.undo) return field.undo(draft, applied);
  return { ...draft, [key]: (applied as Record<string, unknown>)[key] } as T;
}

/** A problem she can act on («حدّدي الهدف الشهري»): its message is shown as it is. Any other failure while saving
 *  shows the surface's own fallback, never a technical message. */
export function draftProblem(message: string) {
  const problem = new Error(message);
  problem.name = "DraftProblem";
  return problem;
}

export function draftErrorMessage(problem: unknown, fallback: string) {
  const error = problem as { name?: string; message?: string } | null;
  return error?.name === "DraftProblem" && error.message ? error.message : fallback;
}
