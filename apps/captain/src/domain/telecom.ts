// Telecom as the captain does it: he takes the cash of who asks and pays for them, so what he owes grows until it is refused. The money rules
// (a quote, its reservation, one request once) are the shared ones of the kit; here is only how he fills it and what an operation tells him.
import { issueText, quoteFor, services, statuses, type Home, type Service, type Transfer } from "../../../../packages/naturecare-ui/src/telecom/model.ts";
import { normalizeSyrianMobileInput, validateSyrianMobile } from "../../../../supabase/functions/_shared/syrian-mobile.ts";
import { money } from "./model.ts";

export type TelecomNet = "syriatel" | "mtn";
export type TelecomKind = "" | "_bill" | "_cash";
export type TelecomDraft = { net: TelecomNet | null; kind: TelecomKind | null; phone: string; version: string };
export const NETS: Record<TelecomNet, string> = { syriatel: "سيرياتيل", mtn: "MTN" };
/** Each service: its name, whose line it is for, what its number is called, and what he does with the amount. */
export const KINDS: Record<TelecomKind, { name: string; line: string; phone: string; ask: string; send: string; id: string }> = {
  "": { name: "شحن رصيد", line: "خط مسبق الدفع", phone: "رقم الموبايل", ask: "كم تشحن؟", send: "الشحن", id: "credit" },
  _bill: { name: "تسديد فاتورة", line: "خط لاحق الدفع. يُسدَّد المبلغ الذي تختاره فقط", phone: "رقم خط الفاتورة", ask: "كم تسدّد؟", send: "التسديد", id: "bill" },
  _cash: { name: "كاش", line: "محفظة هاتف فعّالة على الشبكة نفسها", phone: "رقم المحفظة", ask: "كم تحوّل؟", send: "التحويل", id: "cash" },
};
export const kindOf = (service: Service): TelecomKind => (service.endsWith("_bill") ? "_bill" : service.endsWith("_cash") ? "_cash" : "");
export const netOf = (service: Service): TelecomNet => (service.startsWith("mtn") ? "mtn" : "syriatel");
export const serviceOf = (net: TelecomNet | null, kind: TelecomKind | null): Service | null => (net ? `${net}${kind ?? ""}` as Service : null);
const titleOf = (service: Service) => (service in services ? `${KINDS[kindOf(service)].name}، ${NETS[netOf(service)]}` : "");

/** The network of a number by its first figures; null while they say none. */
export function networkOf(raw: string): TelecomNet | null {
  const phone = normalizeSyrianMobileInput(raw).replace(/^\+963/, "0"), code = phone.slice(0, 3);
  return ["093", "098", "099"].includes(code) ? "syriatel" : ["094", "095", "096"].includes(code) ? "mtn" : null;
}

export type TelecomAmount = { amount: number; /** Its offer; "" before the network is known; null when it is out of the service now. */ version: string | null };
export function amountsOf(home: Home, net: TelecomNet | null, kind: TelecomKind | null): TelecomAmount[] {
  const service = serviceOf(net, kind);
  const all: TelecomAmount[] = service
    ? [...home.tariffs.filter((t) => t.service === service).map(({ amount, version }) => ({ amount, version })), ...(home.unavailable ?? []).filter((t) => t.service === service).map(({ amount }) => ({ amount, version: null }))]
    : [...new Set(home.tariffs.filter((t) => kindOf(t.service) === (kind ?? "")).map((t) => t.amount))].map((amount) => ({ amount, version: "" }));
  return all.sort((a, b) => a.amount - b.amount);
}

/** One change of what he fills. `wish` is the amount he touched, `fixed` that he chose the network himself. */
export function choose(home: Home, draft: TelecomDraft, change: Partial<Omit<TelecomDraft, "version">>, wish: number | null, fixed = false): TelecomDraft {
  const next = { ...draft, ...change, kind: change.kind ?? draft.kind ?? "" };
  if (change.phone !== undefined) {
    next.phone = normalizeSyrianMobileInput(change.phone);
    if (!fixed) next.net = networkOf(next.phone) ?? draft.net;
  }
  const service = serviceOf(next.net, next.kind);
  return { ...next, version: home.tariffs.find((t) => t.service === service && t.amount === wish)?.version ?? "" };
}

/** What still keeps him from the review, in the order he fills it. */
export function telecomMissing(home: Home, draft: TelecomDraft, wish: number | null): "phone" | "net" | "service" | "amount" | null {
  if (!validateSyrianMobile(draft.phone).valid) return "phone";
  const service = serviceOf(draft.net, draft.kind);
  if (!service) return "net";
  if (!home.tariffs.some((t) => t.service === service)) return "service";
  return wish !== null && quoteFor(home, service, draft.version, draft.phone) ? null : "amount";
}

/** The shared sentences are written to a woman; he reads his own. */
export function ownWords(text: string): string {
  if (text === "طلب مطابق قيد المتابعة") return "العملية نفسها أُرسلت من قبل وما زالت قيد المتابعة، فلم تُرسل ثانية. تجدها في السجل.";
  return text.replaceAll("اختاري", "اختر").replaceAll("تحقّقي", "تحقّق").replaceAll("حدّثي", "حدّث").replaceAll("راجعي", "راجع").replaceAll("لا تعيدي", "لا تُعد").replaceAll("أعيدي", "أعد");
}

export const returned = (row: Pick<Transfer, "status">) => row.status === "reject" || row.status === "refunded";
/** One operation at the head of its page. The cash he took goes back to its owner when it was refused or taken back. */
export function telecomFace(row: Transfer): { tone: "wait" | "done" | "stop"; title: string; amount: number; text: string; returned: boolean } {
  const back = returned(row), kind = kindOf(row.service);
  if (back) {
    const why = row.status === "reject" ? ownWords(issueText(row)) : "";
    return { tone: "stop", title: "أعد لصاحب الخط", amount: row.price, returned: true, text: `${row.status === "refunded" ? "استُردّت بعد نجاحها." : why ? `رُفضت: ${why}` : "رُفضت."} خُصم المبلغ من عهدتك، فلم يعد عليك للإدارة.` };
  }
  if (row.status === "wait") return { tone: "wait", title: row.issue === "verification" ? "العملية قيد التحقق" : "بانتظار تأكيد الشركة", amount: row.amount, returned: false, text: "لا ترسلها مرة ثانية. زادت عهدتك مؤقتاً، وتعود كما كانت إن رُفضت." };
  return { tone: "done", title: kind === "_bill" ? "سُدّدت الفاتورة" : kind === "_cash" ? "وصل المبلغ إلى المحفظة" : "وصل الشحن إلى الخط", amount: row.amount, returned: false, text: "" };
}

const LINE = { wait: { icon: "hourglass", tone: "plain", state: "تنتظر" }, accept: { icon: "checkc", tone: "good", state: "تمّت" }, reject: { icon: "xc", tone: "bad", state: "مرفوضة" }, refunded: { icon: "undo", tone: "warn", state: "مستردّة" } } as const satisfies Record<keyof typeof statuses, unknown>;
export const telecomRow = (row: Pick<Transfer, "status" | "service">) => ({ ...LINE[row.status], title: titleOf(row.service) });

/** The receipt he may give to the owner of the line: nothing in it is about his own custody. */
export function telecomShare(row: Transfer, currency: string): string {
  return [`خدمات الاتصالات، العملية ${row.transfer_no}`, `${titleOf(row.service)}: ${money(row.amount, currency)}`, `الرقم: \u2066${row.phone}\u2069`, `المدفوع: ${money(row.price, currency)}`,
    `الحالة: ${LINE[row.status].state}${returned(row) ? "، يُعاد المبلغ" : ""}`, ...(row.transfer_ref ? [`مرجع الشركة: \u2066${row.transfer_ref}\u2069`] : [])].join("\n");
}
