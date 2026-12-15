export type AdPlatform = "facebook" | "instagram";
export const platformName: Record<AdPlatform, string> = { facebook: "فيسبوك", instagram: "إنستغرام" };
export type PageStatus = "pending" | "awaiting_meta" | "verification" | "verified" | "rejected" | "revoked";
export type CampaignStatus = "draft" | "submitted" | "changes_needed" | "quoted" | "funded" | "meta_review" | "active" |
  "pause_requested" | "paused" | "stopped" | "settled" | "cancelled" | "rejected";

export type AdPage = {
  id: string;
  platform: AdPlatform;
  url: string;
  label: string;
  owner_id: string;
  meta_page_id: string | null;
  access_state?: string | null;
  meta_discovered_id?: string | null;
  status: PageStatus;
  note?: string | null;
  approval_url?: string | null;
  updated_at: string;
  verified_at?: string | null;
  simulated?: boolean;
};
export type AdObjective = "messages" | "traffic" | "reach" | "engagement" | "leads" | "sales";
export type MessageDestination = "messenger" | "whatsapp" | "instagram_direct";
export type ObjectiveDetails = { message_destination?: MessageDestination; welcome_message?: string; utm?: string; form_id?: string; privacy_url?: string; pixel_event?: string };
export type AdPost = {
  meta_post_id: string; permalink: string; caption: string; thumbnail_url?: string | null;
  media_type: "image" | "video" | "text" | "carousel"; posted_at: string; eligible?: boolean; reason?: string | null; simulated?: boolean;
};
export type BudgetType = "daily" | "lifetime";
export type AdPrice = {
  available: true; budget_type: BudgetType; daily_budget: number | null; duration_days: number; provider_budget: number;
  provider_currency: string; fx_rate: number; media_budget: number; fee_rate: number; fee: number; tax_rate: number; tax: number;
  total: number; wallet_currency: string; balance: number; after_hold: number; shortfall: number; pricing_version: string;
  account_id: string | null; expires_at: string;
};
export type AdPricing = {
  available: boolean; reason: string | null; fee_rate: number; tax_rate: number; fx_rate: number | null; provider_currency: string;
  wallet_currency: string; min_daily_budget: number; quote_minutes: number; version: string;
};
export type CreativeType = "post" | "image" | "video";
export type AdDraft = {
  page_id: string;
  product_id?: string | null;
  title: string;
  creative_url: string;
  creative_type: CreativeType;
  body: string;
  headline: string;
  objective: AdObjective;
  destination: string;
  region: string;
  budget: number;
  duration_days: number;
  mode: "quick" | "advanced";
  placements: string[];
  start_at?: string | null;
  audience?: string | null;
  budget_type?: BudgetType;
  provider_budget?: number | null;
  objective_details?: ObjectiveDetails;
  post?: AdPost | null;
};
export type AdQuote = {
  id: string;
  version: number;
  media_budget: number;
  fee: number;
  tax: number;
  total: number;
  currency: string;
  wallet_currency?: string;
  requires_provider_spent?: boolean;
  fx_rate?: number | null;
  expires_at: string;
  note?: string | null;
  auto?: boolean;
  approved_at?: string | null;
  approved_total?: number | null;
};
export type AdEvent = { kind: string; note: string | null; created_at: string };
export type AdReport = {
  spent: number;
  provider_spent?: number | null;
  provider_currency?: string | null;
  impressions?: number | null;
  clicks?: number | null;
  messages?: number | null;
  note?: string | null;
  created_at: string;
};
export type AdReceipt = {
  reserved: number;
  total: number;
  released: number;
  spent: number;
  actual_media_spent?: number | null;
  company_covered_amount?: number | null;
  provider_spent?: number | null;
  provider_currency?: string | null;
  fee: number;
  tax: number;
  settled_at: string;
  note?: string | null;
};
export type AdCampaign = AdDraft & {
  id: string;
  owner_id: string;
  status: CampaignStatus;
  submitted_at?: string | null;
  meta_campaign_id?: string | null;
  archived_at?: string | null;
  created_at: string;
  updated_at: string;
  tracking_code?: string | null;
  delivered_orders?: number | null;
  cost_per_delivered_order?: number | null;
  quote?: AdQuote | null;
  report?: AdReport | null;
  events?: AdEvent[];
  receipt?: AdReceipt | null;
  hold_pending?: boolean;
  approval?: { approved_total: number; approved_at: string; pricing_version: string } | null;
  note?: string | null;
};
export type AdsWorkspace = {
  enabled: boolean;
  selected_id?: string | null;
  wallet?: { available: number; reserved: number };
  pages?: AdPage[];
  campaigns?: AdCampaign[];
  settings?: { min_budget: number; max_budget: number; max_duration_days: number; currency?: string;
    pricing?: AdPricing; objectives?: AdObjective[]; simulation?: boolean };
  simulation_result?: string;
};
type Tone = "neutral" | "success" | "warning" | "danger" | "info";
export const pageState: Record<PageStatus, [string, Tone]> = {
  pending: ["بانتظار إرسال الطلب", "info"],
  awaiting_meta: ["بانتظار موافقتكِ في Meta", "warning"],
  verification: ["قيد التحقق", "info"],
  verified: ["جاهزة للإعلان", "success"],
  rejected: ["بحاجة إلى تعديل", "danger"],
  revoked: ["أُلغي التفويض", "danger"],
};
export const campaignState: Record<CampaignStatus, [string, Tone]> = {
  draft: ["مسودة", "neutral"],
  submitted: ["قيد المراجعة", "info"],
  changes_needed: ["بانتظار تعديلكِ", "warning"],
  quoted: ["بانتظار موافقتكِ", "warning"],
  funded: ["حُجز المبلغ", "info"],
  meta_review: ["قيد مراجعة Meta", "info"],
  active: ["نشطة", "success"],
  pause_requested: ["بانتظار تأكيد الإيقاف", "warning"],
  paused: ["متوقفة مؤقتاً", "warning"],
  stopped: ["بانتظار التسوية", "info"],
  settled: ["سُوّيت", "success"],
  cancelled: ["ملغاة", "neutral"],
  rejected: ["مرفوضة", "danger"],
};
export const activeStatuses = new Set<CampaignStatus>(["funded", "meta_review", "active", "pause_requested", "paused", "stopped"]);
export const closedStatuses = new Set<CampaignStatus>(["settled", "cancelled", "rejected"]);
export const neededStatuses = new Set<CampaignStatus>(["changes_needed", "quoted"]);
export const canEdit = (campaign: AdCampaign) => campaign.status === "draft" || campaign.status === "changes_needed";
export const quoteValid = (quote: AdQuote, now = Date.now()) => Date.parse(quote.expires_at) > now;

export function metaLink(value: string, platform?: AdPlatform): string | null {
  const clean = value.trim();
  if (!clean.startsWith("https://") || /[\s\\]/.test(clean)) return null;
  try {
    const url = new URL(clean);
    if (url.protocol !== "https:" || url.username || url.password || url.port || !url.hostname.includes(".")) return null;
    const host = url.hostname.toLowerCase();
    if (platform === "facebook" && !["facebook.com", "www.facebook.com", "m.facebook.com", "web.facebook.com", "business.facebook.com"].includes(host)) return null;
    if (platform === "instagram" && !["instagram.com", "www.instagram.com"].includes(host)) return null;
    if (platform && url.pathname === "/") return null;
    return url.toString();
  } catch {
    return null;
  }
}

export const objectiveInfo: Record<AdObjective, { title: string; example: string; result: string }> = {
  messages: { title: "رسائل من زبائن", example: "زبونة بتسأل عن السعر أو بتطلب مباشرة", result: "المحادثات" },
  traffic: { title: "زيارات للموقع", example: "زيارات لصفحة المنتج أو متجركِ", result: "نقرات الرابط" },
  engagement: { title: "تفاعل مع المنشور", example: "إعجابات وتعليقات ومشاركات تزيد الثقة", result: "التفاعلات" },
  reach: { title: "وصول أكبر", example: "يظهر الإعلان لأكبر عدد من الناس بالمنطقة", result: "الوصول" },
  leads: { title: "عملاء محتملون", example: "نموذج بالاسم والرقم داخل فيسبوك أو إنستغرام", result: "العملاء المحتملون" },
  sales: { title: "مبيعات", example: "مشتريات من متجر مرتبط بحدث تحويل مثبت", result: "المشتريات" },
};
export const destinationName: Record<MessageDestination, string> = { messenger: "ماسنجر", whatsapp: "واتساب", instagram_direct: "رسائل إنستغرام" };

type Track = [string, Tone];
export type CampaignTracks = { request: Track; delivery: Track; funding: Track; primary: Track; next: string | null };
/** The four tracks of one campaign (request, Meta delivery, funding, sync) and the one state that matters to her now. */
export function campaignTracks(c: AdCampaign, now = Date.now()): CampaignTracks {
  const launched = !!c.meta_campaign_id;
  const settled = !!c.receipt;
  const request: Track = c.status === "draft" ? ["مسودة", "neutral"]
    : c.status === "submitted" ? c.hold_pending ? ["بانتظار تفويض", "warning"] : ["وصل الطلب", "info"]
    : c.status === "changes_needed" ? ["يحتاج تعديل", "warning"]
    : c.status === "quoted" ? ["بانتظار موافقتكِ", "warning"]
    : c.status === "cancelled" ? ["ملغى", "neutral"]
    : c.status === "rejected" && !launched ? ["مرفوض", "danger"]
    : c.status === "funded" ? ["قيد التجهيز", "info"] : ["أُرسل إلى Meta", "success"];
  const delivery: Track = !launched ? ["لم يجهز", "neutral"]
    : c.status === "meta_review" ? ["قيد المراجعة", "info"]
    : c.status === "active" ? c.start_at && Date.parse(c.start_at) > now ? ["مجدول", "info"] : ["نشط", "success"]
    : c.status === "pause_requested" ? ["بانتظار تأكيد الإيقاف", "warning"]
    : c.status === "paused" ? ["متوقف", "warning"]
    : c.status === "rejected" ? ["مرفوض", "danger"]
    : c.status === "stopped" || c.status === "settled" ? ["انتهى", "neutral"] : ["حالة غير مؤكدة", "warning"];
  const accepted = !!c.quote && (c.status !== "quoted" && c.status !== "submitted" && c.status !== "changes_needed" && c.status !== "draft");
  const funding: Track = settled ? Number(c.receipt!.total) > 0 ? ["مسوّى", "success"] : ["حُرر الحجز", "neutral"]
    : c.hold_pending ? ["الحجز بعد اكتمال التفويض", "warning"]
    : c.status === "quoted" ? ["بانتظار الحجز", "warning"]
    : accepted ? c.status === "stopped" ? ["بانتظار التسوية", "info"] : ["محجوز", "info"]
    : ["لا حجز", "neutral"];
  let primary: Track = request;
  let next: string | null = null;
  if (c.status === "draft") next = "أكملي الطلب";
  else if (c.status === "changes_needed") next = "عدّلي الطلب";
  else if (c.status === "quoted") next = "راجعي العرض";
  else if (c.hold_pending) next = "أكملي التفويض";
  if (launched && !settled) primary = delivery;
  if (c.status === "stopped") primary = funding;
  if (settled) primary = c.status === "settled" ? ["سُوّيت", "success"] : request;
  return { request, delivery, funding, primary, next };
}

export type Metric = { label: string; value: string | null; hint: string; state: "value" | "unavailable" | "zero" | "pending" };
/** Ratios come from compatible totals only: CTR = link clicks ÷ impressions, CPC = spend ÷ link clicks, CPM = spend × 1000 ÷ impressions. */
export function adRatios(spend: number | null | undefined, impressions: number | null | undefined, clicks: number | null | undefined) {
  const ok = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n);
  return {
    ctr: ok(clicks) && ok(impressions) && impressions > 0 ? clicks / impressions : null,
    cpc: ok(spend) && ok(clicks) && clicks > 0 ? spend / clicks : null,
    cpm: ok(spend) && ok(impressions) && impressions > 0 ? spend * 1000 / impressions : null,
  };
}
