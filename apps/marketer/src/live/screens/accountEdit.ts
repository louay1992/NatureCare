// The checks the profile and security sections make before it asks the server to change her name, phone or password (no React: tested
// in Node). Each problem belongs to the field it is about, so the kit Field shows it on its own error line, where the
// sheet's reveal keeps it above the keyboard; the server repeats every check, and only its refusals go in a banner.
import { phoneProblem } from "../model.ts";

export type EditField = "name" | "phone" | "password";
/** `value`: the new name, phone or password; `password`: the current password; `confirm`: the new password again. */
export type EditValues = { value: string; password: string; confirm: string };
export type EditKey = keyof EditValues;
export type EditProblems = Partial<Record<EditKey, string>>;

export function editProblems(field: EditField, { value, password, confirm }: EditValues): EditProblems {
  const out: EditProblems = {};
  if (field === "name") {
    if (value.trim().length < 2) out.value = "اكتبي الاسم الكامل.";
    return out;
  }
  if (!password) out.password = "اكتبي كلمة المرور الحالية.";
  if (field === "phone") {
    const problem = phoneProblem(value);
    if (problem) out.value = problem;
    return out;
  }
  if (value.length < 8) out.value = "اكتبي كلمة جديدة من 8 أحرف على الأقل.";
  else if (value === password) out.value = "اختاري كلمة مرور مختلفة عن الحالية.";
  if (!confirm) out.confirm = "أعيدي كتابة كلمة المرور الجديدة هنا.";
  else if (confirm !== value) out.confirm = "كلمتا المرور غير متطابقتين.";
  return out;
}

/** The fields in the order the form shows them: the current password first (phone and password), then the new value,
 *  then its confirmation. */
const order: EditKey[] = ["password", "value", "confirm"];

/** The first field on screen with a problem: the one to focus after «حفظ التغيير». */
export function firstProblem(problems: EditProblems): EditKey | undefined {
  return order.find((key) => !!problems[key]);
}
