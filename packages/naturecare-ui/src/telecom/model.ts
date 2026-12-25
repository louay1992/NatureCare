import { validateSyrianMobile } from "../../../../supabase/functions/_shared/syrian-mobile.ts";

export const services = {
  syriatel: "رصيد سيرياتيل",
  mtn: "رصيد MTN",
  syriatel_bill: "فاتورة سيرياتيل",
  mtn_bill: "فاتورة MTN",
  syriatel_cash: "سيرياتيل كاش",
  mtn_cash: "MTN Cash",
};
export const statuses = {
  wait: { title: "معلّقة", tone: "warning", detail: "حُجز المبلغ من رصيدك بانتظار تأكيد التحويل. لا تعيدي الإرسال." },
  accept: { title: "ناجحة", tone: "success", detail: "تمّ التحويل وتثبيت الخصم من المبلغ المحجوز." },
  reject: { title: "مرفوضة", tone: "danger", detail: "لم يتمّ التحويل. أُلغي الحجز بالكامل دون خصم." },
  refunded: { title: "مستردّة", tone: "info", detail: "أُعيد المبلغ المقتطع إلى رصيدك. يظهر الاسترداد في كشف الحركات." },
} as const;
export type Status = keyof typeof statuses;
export type Service = keyof typeof services;
export type Tariff = { service: Service; amount: number; price: number; version: string; expires_at: string };
export type Home = {
  custody?: boolean;
  available: number;
  held: number;
  tariffs: Tariff[];
  unavailable?: Pick<Tariff, "service" | "amount">[];
};
export type Quote = Tariff & { custody?: boolean; phone: string; available: number };
export type Transfer = {
  request_id: string;
  transfer_no: number;
  service: Service;
  amount: number;
  price: number;
  status: Status;
  phone: string;
  created_at: string;
  updated_at: string;
  provider_order_id: string | null;
  transfer_ref: string | null;
  issue?: "amount" | "line" | "verification" | "unsent" | "unavailable" | null;
  balance_before: number;
  balance_after: number;
};
export const serviceCodes = Object.keys(services) as Service[];
export const statusCodes = Object.keys(statuses) as Status[];
export const isCash = (service: Service) => service.endsWith("_cash");
export const isBill = (service: Service) => service.endsWith("_bill");
export function lineHint(service: Service) {
  if (isCash(service)) return "";
  const network = service.startsWith("mtn") ? "MTN" : "سيرياتيل";
  return isBill(service)
    ? "لتسديد خط لاحق الدفع فقط. إذا كان خطّك مسبق الدفع اختاري رصيد " + network + "."
    : "للخطوط مسبقة الدفع فقط. إذا كان خطّك فاتورة اختاري فاتورة " + network + ".";
}
export function issueText(row: Transfer) {
  if (row.status === "wait" && row.issue === "verification") return "قيد التحقق من ردّ المزوّد. المبلغ محجوز، لا تعيدي الطلب.";
  if (row.status !== "reject") return "";
  if (row.issue === "unsent") return "لم يُرسل الطلب. حدّثي الباقات وراجعي السعر قبل المحاولة.";
  if (row.issue === "amount") return "المبلغ غير متاح لهذه الخدمة. اختاري مبلغاً آخر.";
  if (row.issue === "unavailable") return "الخدمة غير متاحة حالياً.";
  if (isCash(row.service)) return "تعذّرت تعبئة المحفظة. تحقّقي من رقم المحفظة والشبكة.";
  const network = row.service.startsWith("mtn") ? "MTN" : "سيرياتيل";
  const definite = row.issue === "line";
  return isBill(row.service)
    ? (definite ? "هذا الخط مسبق الدفع. " : "تعذّر تسديد الفاتورة. إذا كان خطّك مسبق الدفع ") + "اختاري رصيد " + network + "."
    : (definite ? "هذا الخط لاحق الدفع. " : "تعذّر شحن الرصيد. إذا كان خطّك فاتورة ") + "اختاري فاتورة " + network + ".";
}
export const phoneLabel = (service: Service) =>
  isCash(service) ? "رقم المحفظة" : isBill(service) ? "رقم خط الفاتورة" : "رقم الموبايل";
const uuid = (id: unknown): id is string =>
  typeof id === "string" && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id);
const positive = (n: number) => Number.isSafeInteger(n) && n > 0;
const balance = (n: number) => Number.isFinite(n) && Math.abs(n) <= Number.MAX_SAFE_INTEGER;
const date = (s: string) => typeof s === "string" && Number.isFinite(Date.parse(s));
const reference = (s: string | null) => s === null || (typeof s === "string" && s.length > 0 && s.length <= 256);
const offer = (t: Tariff) =>
  t && serviceCodes.includes(t.service) && positive(t.price) && positive(t.amount) && uuid(t.version) && date(t.expires_at);

export function readHome(value: unknown, now = Date.now()): Home {
  const h = value as Home;
  if (
    !h ||
    !balance(h.available) ||
    !Number.isSafeInteger(h.held) ||
    h.held < 0 ||
    !Array.isArray(h.tariffs) ||
    !h.tariffs.every(offer) ||
    new Set(h.tariffs.map((t) => t.service + ":" + t.amount)).size !== h.tariffs.length
  )
    throw Error("invalid_home");
  const unavailable = Array.isArray(h.unavailable)
    ? h.unavailable
        .filter((x) => x && serviceCodes.includes(x.service) && positive(x.amount))
        .map(({ service, amount }) => ({ service, amount }))
    : [];
  return {
    available: h.available,
    held: h.held,
    tariffs: h.tariffs.filter((t) => Date.parse(t.expires_at) > now),
    ...(unavailable.length ? { unavailable } : {}),
  };
}

export function quoteFor(home: Home, service: Service, version: string, raw: string, now = Date.now()): Quote | null {
  const phone = validateSyrianMobile(raw).local;
  const t = home.tariffs.find((row) => row.service === service && row.version === version);
  if (
    !phone ||
    !t ||
    !offer(t) ||
    !balance(home.available) ||
    (!home.custody && home.available < t.price) ||
    Date.parse(t.expires_at) <= now
  )
    return null;
  return { ...t, phone, available: home.available, ...(home.custody ? { custody: true } : {}) };
}

// The review snapshot is immutable. A fresh read is required even after the local payout challenge.
// Transmit no price, balance or choices of intermediaries. SQL checks owner, version and funds under lock.
export function reservation(owner: string, id: string, quote: Quote, fresh: Home, now = Date.now()) {
  const current = quoteFor(fresh, quote.service, quote.version, quote.phone, now);
  if (
    !!quote.custody !== !!fresh.custody ||
    !uuid(id) ||
    !uuid(owner) ||
    !current ||
    current.amount !== quote.amount ||
    current.price !== quote.price ||
    current.available !== quote.available ||
    current.expires_at !== quote.expires_at
  )
    return null;
  return {
    p_request: id,
    p_service: current.service,
    p_phone: current.phone,
    p_amount: current.amount,
    p_version: current.version,
    p_owner: owner,
  };
}

export function readTransfer(value: unknown, expected?: string, custody = false): Transfer {
  const row = value as Transfer;
  if (
    !row ||
    !uuid(row.request_id) ||
    (expected && row.request_id !== expected) ||
    !positive(row.transfer_no) ||
    !serviceCodes.includes(row.service) ||
    !statusCodes.includes(row.status) ||
    !positive(row.amount) ||
    !positive(row.price) ||
    typeof row.phone !== "string" ||
    !/^09••••\d{4}$/.test(row.phone) ||
    !date(row.created_at) ||
    !date(row.updated_at) ||
    !reference(row.transfer_ref) ||
    !reference(row.provider_order_id) ||
    !balance(row.balance_before) ||
    !balance(row.balance_after) ||
    (!custody && row.balance_after < 0) ||
    Math.abs(row.balance_before - row.balance_after - (custody ? -row.price : row.price)) > 0.001
  )
    throw Error("invalid_receipt");
  return row;
}

export function readHistory(value: unknown, custody = false): Transfer[] {
  if (!Array.isArray(value)) throw Error("invalid_history");
  return value.map((row) => readTransfer(row, undefined, custody));
}

export function matches(row: Transfer, status: Status | null, term: string) {
  const q = term
    .trim()
    .replace(/^#/, "")
    .toLowerCase()
    .replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) % 16));
  return (
    (!status || row.status === status) &&
    (!q ||
      [services[row.service], String(row.transfer_no), row.phone.slice(-4), row.transfer_ref, row.provider_order_id].some(
        (text) => text?.toLowerCase().includes(q),
      ))
  );
}

export function looksLikeRequest(raw: unknown) {
  if (raw !== null && !uuid(raw)) throw Error("invalid_pending");
  return raw;
}
