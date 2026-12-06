// The shareable greeting: its own card carrying only the occasion, the text and the signature she chose (no points, no
// rank, no account). On Mother's Day she addresses it «إلى أمي» or to a loved one by name, with a dedication line.
import type { SceneId } from "./catalog.ts";

export const SIGNATURE_MAX = 30;
export const RECIPIENT_MAX = 30;
export const DEDICATION_MAX = 80;
export type Signature = { kind: "me" | "none" | "custom"; text: string };
export type Recipient = { kind: "mother" | "custom"; name: string };
export type ShareInput = {
  scene: SceneId;
  title: string;
  subtitle: string;
  greeting: string;
  /** Her own name, for «باسمي». */
  me: string;
  signature: Signature;
  recipient?: Recipient | null;
  dedication?: string;
};
export type ShareCopy = { to: string; title: string; subtitle: string; greeting: string; dedication: string; signature: string; message: string; filename: string };

/** One line of plain text: no control characters, single spaces. */
export const clean = (text: string | null | undefined) => String(text ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();

/** What is missing before the card can be made, field by field (empty when ready). */
export function shareProblems(input: Pick<ShareInput, "signature" | "recipient" | "dedication" | "me">) {
  const sign = clean(input.signature.text), to = clean(input.recipient?.name), line = clean(input.dedication);
  return {
    signature: input.signature.kind === "custom" && !sign ? "اكتبي التوقيع أو اختاري «بدون توقيع»."
      : input.signature.kind === "custom" && sign.length > SIGNATURE_MAX ? `التوقيع ${SIGNATURE_MAX} حرفاً على الأكثر.`
      : input.signature.kind === "me" && !clean(input.me) ? "لا نعرف اسمكِ بعد. اكتبي توقيعاً أو اختاري «بدون توقيع»." : "",
    recipient: input.recipient?.kind === "custom" && !to ? "اكتبي اسم من تهدينها التهنئة."
      : input.recipient?.kind === "custom" && to.length > RECIPIENT_MAX ? `الاسم ${RECIPIENT_MAX} حرفاً على الأكثر.` : "",
    dedication: line.length > DEDICATION_MAX ? `سطر الإهداء ${DEDICATION_MAX} حرفاً على الأكثر.` : "",
  };
}
export const shareReady = (problems: ReturnType<typeof shareProblems>) => !problems.signature && !problems.recipient && !problems.dedication;

export function shareCopy(input: ShareInput): ShareCopy {
  const signature = input.signature.kind === "none" ? "" : clean(input.signature.kind === "me" ? input.me : input.signature.text);
  const to = !input.recipient ? "" : input.recipient.kind === "mother" ? "إلى أمي" : clean(input.recipient.name) ? `إلى ${clean(input.recipient.name)}` : "";
  const dedication = input.recipient ? clean(input.dedication) : "";
  const title = clean(input.title), subtitle = clean(input.subtitle), greeting = clean(input.greeting);
  const message = [to, title, subtitle, greeting === title ? "" : greeting, dedication, signature && `— ${signature}`].filter(Boolean).join("\n");
  return { to, title, subtitle, greeting: greeting === title ? "" : greeting, dedication, signature, message, filename: `naturecare-${input.scene.replace(/_/g, "-")}.png` };
}
