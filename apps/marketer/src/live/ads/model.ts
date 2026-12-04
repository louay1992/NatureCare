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
  meta_discovered_id?: string | null;
  status: PageStatus;
  note?: string | null;
  approval_url?: string | null;
  updated_at: string;
  verified_at?: string | null;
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
  objective: "messages" | "traffic";
  destination: string;
  region: string;
  budget: number;
  duration_days: number;
  mode: "quick" | "advanced";
  placements: string[];
  start_at?: string | null;
  audience?: string | null;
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
};
export type AdsWorkspace = {
  enabled: boolean;
  selected_id?: string | null;
  wallet?: { available: number; reserved: number };
  pages?: AdPage[];
  campaigns?: AdCampaign[];
  settings?: { min_budget: number; max_budget: number; max_duration_days: number; currency?: string };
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
