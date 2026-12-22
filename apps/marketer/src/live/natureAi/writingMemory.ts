import type { Book } from "./followup.ts";
import { normalize } from "./message.ts";

export type WritingChoices = { short: boolean; plain: boolean };
export type WritingRecord = WritingChoices & { savedAt: number };

// Return an allow-listed suggestion, never a message or a phrase copied from the chat.
// Asking to remember something only opens the local editor. Nothing is saved here.
export function writingRequest(raw: string): Partial<WritingChoices> | undefined {
  const q = normalize(raw)
    .replace(/^(?:يا )?(?:زهره|ورده) /, "")
    .replace(/^(?:ممكن|لو سمحتي|من فضلك|بدي(?: ياكي| منك)?) /, "");
  if (
    /^(?:(?:شو|ماذا|ايش) (?:بتتذكري|تتذكرين|بتعرفي|بتحفظي|حافظه|بتتذكريه) عني|(?:شو )?(?:تفضيلاتي|ذاكرتك|ذاكره الكتابه)|(?:انسي|امسحي|احذفي) (?:اسلوبي|تفضيلاتي|ذاكرتك|الذاكره|كل شي))(?: |$)/.test(
      q,
    )
  )
    return {};
  if (!/^(?:[ات]?تذكري|احفظي تفضيلاتي|احفظي اسلوبي)(?: |$)/.test(q)) return;
  return {
    ...(/قصير|مختصر|اختصر|اقصر/.test(q) ? { short: true } : {}),
    ...(/(?:بلا|بدون|من دون) (?:ايموجي|رموز)/.test(q) ? { plain: true } : {}),
  };
}

export function rememberWriting(
  book: Book,
  choices: WritingChoices,
  approved: boolean,
  savedAt = Date.now(),
): Book {
  if (approved !== true || book.disabled) throw Error("writing_consent_required");
  const writing = { short: choices.short, plain: choices.plain, savedAt };
  if (!valid(writing)) throw Error("invalid_writing_preferences");
  return { ...book, writing };
}

function valid(value?: WritingRecord): value is WritingRecord {
  return (
    !!value &&
    typeof value.short === "boolean" &&
    typeof value.plain === "boolean" &&
    (value.short || value.plain) &&
    Number.isSafeInteger(value.savedAt) &&
    value.savedAt > 0 &&
    value.savedAt <= 8640000000000000
  );
}

export function writingPreferences(book?: Book | null, temporary = false): WritingChoices | undefined {
  if (temporary || book?.disabled || !valid(book?.writing)) return;
  const { short, plain } = book.writing;
  return { short, plain };
}

export function forgetWriting(book: Book): Book {
  const next = { ...book };
  delete next.writing;
  return next;
}
