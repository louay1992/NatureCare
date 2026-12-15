// The supervisor's sign-up (owner's brief, section 4), as pure rules RegisterScreen, AuthPages and their tests share:
// the sales manager's assignment code (8 characters, a Latin letter first), her first team's name and its joining code
// (6 digits, zeros kept, Arabic and Latin digits alike). The server checks all of it again.
import { registerProblems, type RegisterForm } from "../model.ts";

/** Arabic-Indic and Persian digits as Latin ones; every other character unchanged. */
export function latinDigits(text: string): string {
  return text.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));
}

/** The assignment code as the server compares it: trimmed, Latin digits, capitals. */
export function assignmentCode(text: string): string {
  return latinDigits(text.trim()).replace(/\s+/g, "").toUpperCase();
}

/** The team's joining code: six digits, leading zeros kept. */
export function joiningCode(text: string): string {
  return latinDigits(text.trim()).replace(/\s+/g, "");
}

export function supervisorRegisterProblems(f: RegisterForm): Partial<Record<keyof RegisterForm, string>> {
  const out = registerProblems(f);
  delete out.code;
  if (!/^[A-Z][A-Z0-9]{7}$/.test(assignmentCode(f.code))) out.code = "كود مديرة المبيعات 8 خانات، أولها حرف لاتيني.";
  if ((f.teamName ?? "").trim().replace(/\s+/g, " ").length < 2) out.teamName = "اكتبي اسم فريقكِ الأول.";
  if (!/^[0-9]{6}$/.test(joiningCode(f.teamCode ?? ""))) out.teamCode = "كود انضمام الفريق 6 أرقام.";
  return out;
}
