import type { Selection } from "./message";
import type { Product, Quote } from "../model";
export const stops = {
  size: "تحديد العبوة",
  area: "اختيار المنطقة",
  stock: "تأكيد التوفّر",
  review: "مراجعة السعر",
  week: "خطة الأسبوع",
};
export type Stop = keyof typeof stops;
export type Saved = {
  key: string;
  version: number;
  step: number;
  reason: Stop;
  lines: { id: string; qty: number }[];
  area: string | null;
  province: string | null;
};
export type Local = Saved & { title: string; pending: boolean; until: number };
export type Cloud = Saved & { expires: string; changed: string };
export type Job = {
  key: string;
  product: string;
  style: number;
  job: "poster" | "campaign";
  notify: boolean;
  state: "waiting" | "cancelled" | "done";
  expires: string;
};
export type GroupSummary = {
  members: number;
  active: number;
  orders: number;
  delivered: number;
  late: number;
  newcomers: number;
  leaders: { name: string; units: number }[];
};
export type Period = { start: string; end: string; accepted: number; delivered: number; profit: number | null };
export type Billing = {
  trial: true;
  price: number;
  balance: number;
  units: number;
  auto: boolean;
  active: boolean;
  until: string | null;
  latest: string | null;
  ticket: string | null;
  deadline: string;
  start: string;
  end: string;
  warning: boolean;
  receipts: { receipt: string; reference: string; issued: string; amount: number }[];
};
export type Care = {
  id: string;
  ref: number;
  at: string;
  returned: boolean;
  repeated: boolean;
  consent?: { day?: string; asked?: string; complaint?: string } | null;
};
export type Margin = {
  id: string;
  ref: number;
  expected: number | null;
  entries: { ref: string; kind: string; amount: number; at: string }[];
};
export type Audience = { title: string; samples: number; delivered: number; net: number | null };
export type Ad = { covered: boolean; approved: boolean; meta: boolean };
export type WorkspaceBook = {
  work?: Local[];
  style?: number;
  weekly?: { product: string; step: number; style: number };
};
export type Tool =
  | "attribute"
  | "plans"
  | "sync"
  | "drop"
  | "jobs"
  | "scheduleReport"
  | "reports"
  | "resumeReport"
  | "cancelReport"
  | "queue"
  | "finish"
  | "cancel"
  | "billing"
  | "previewMonth"
  | "activate"
  | "renewal"
  | "refund"
  | "team"
  | "performance"
  | "campaign"
  | "profit"
  | "care"
  | "remind"
  | "complaint"
  | "withdraw"
  | "satisfied"
  | "adReview";
export function project(s: Saved): Saved {
  return {
    key: s.key,
    version: s.version,
    reason: s.reason,
    step: s.step,
    area: s.area,
    province: s.province,
    lines: s.lines.map(({ id, qty }) => ({ id, qty })),
  };
}
export function restore(s: Saved, index: Map<string, Product>): Selection | null {
  if (!s.lines.length || s.lines.some((l) => !index.has(l.id) || l.qty < 1 || l.qty > 99)) return null;
  return {
    lines: s.lines.map(({ id, qty }) => ({ id, qty, hints: [], term: "" })),
    area: s.area || "",
    province: s.province || "",
    intent: "buy",
    express: false,
  };
}
export function delta(a: { q: Quote; margin: number }, b: { q: Quote; margin: number }) {
  const shared = a.q.items
    .filter((x) => x.product_id && b.q.items.some((y) => x.product_id === y.product_id))
    .map((x) => x.name);
  const gifts = b.q.items.filter((x) => x.offer?.role === "free").map((x) => x.name);
  return {
    shared,
    gifts,
    extra: b.q.total - a.q.total,
    profit: b.margin - a.margin,
    delivery: b.q.delivery_fee - a.q.delivery_fee,
  };
}
export function damascus(at: string) {
  const d = new Date(at);
  if (!Number.isFinite(d.getTime())) throw Error("invalid_time");
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Damascus",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const field = (key: string) => parts.find((x) => x.type === key)?.value;
  const h = Number(field("hour"));
  return { day: [field("year"), field("month"), field("day")].join("-"), quiet: !(h >= 10 && h < 19) };
}
export function eligible(c: Care, at: string) {
  const { day, quiet } = damascus(at),
    blocked = !!(c.consent?.complaint || c.repeated || c.returned);
  return {
    blocked,
    ask: !blocked && !quiet && !c.consent?.asked,
    repeat: !blocked && !quiet && c.consent?.day === day,
  };
}
export function classify(p: Product, saved: number | undefined) {
  if (saved == null) return "ما في ربح محفوظ";
  if (saved <= 0) return "ربح صفري أو سالب";
  if (!p.open_profit && saved > p.max_profit) return "فوق السقف الحالي";
  return "";
}
export function themeFor(s: string) {
  if (/ورد|زهري|وردي/.test(s)) return 1;
  if (/ذهب|داف|شمس/.test(s)) return 2;
  if (/غامق|ليل|داكن/.test(s)) return 3;
  if (/طبيع|أخضر|اخضر|نبات/.test(s)) return 0;
  return null;
}
