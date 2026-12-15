// The server computes every price, including the review. The write replays the
// reviewed scope and version, never a new selection read from the form.
import type { Rpc } from "./client";
import type { SupervisorSession } from "./data";
import { normalizeJoinCode } from "./joinCode.ts";
import { latinDigits } from "./register.ts";

export type Limits = { team_id: string; team: string; margin: number; min: number; max: number };
export type PriceRow = {
  id: string; name: string; category: string; category_id?: string; family: boolean; custom: boolean;
  base: number; margin: number; before: number | null; after: number | null;
};
export type PriceScope = "default" | "selected" | "inherit";
type Selection =
  | { scope: "default"; products: null; margin: number }
  | { scope: "selected"; products: string[]; margin: number }
  | { scope: "inherit"; products: string[]; margin: null };
export type Catalog = Limits & { scope: "catalog" | PriceScope; products: PriceRow[]; proposed: number | null; revision: string };
export type PricingReview = { document: Catalog; selection: Selection };
export type TeamDraft = { name: string; code: string; margin: number };
export type BlockingOrder = {
  order_no: number; status: string; reason: string; created_at: string; team: string; total: number;
  shipping: boolean; waiting: boolean; items: { name: string; qty: number }[];
};

export const marginHint = (limits: Limits) => "من " + limits.min + "% إلى " + limits.max + "% حسب حدود الإدارة.";

/** Decimal keyboard input, including Arabic Indic and Persian digits. Zero is a valid rate when allowed. */
export function parseMargin(raw: string, limits: Limits): number | null {
  const clean = latinDigits(raw.trim()).replace(/[٫,]/g, ".");
  if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(clean)) return null;
  const n = Number(clean);
  return n >= limits.min && n <= limits.max ? n : null;
}

export function additionalTeam(name: string, code: string, rate: string, limits: Limits): TeamDraft | null {
  const clean = name.trim().replace(/\s+/g, " ");
  const normalized = normalizeJoinCode(code);
  const margin = parseMargin(rate, limits);
  if (clean.length < 2 || clean.length > 120 || !/^[0-9]{6}$/.test(normalized) || margin === null) return null;
  return { name: clean, code: normalized, margin };
}

export function pricingSelection(catalog: Catalog, scope: PriceScope, ids: string[], rate: string): Selection | null {
  const margin = parseMargin(rate, catalog);
  if (scope === "default") return margin === null || margin === catalog.margin ? null : { scope, products: null, margin };
  if (ids.length === 0 || ids.length > 1000) return null;
  const set = new Set(ids);
  const selected = catalog.products.filter(p => set.has(p.id));
  if (selected.length !== ids.length) return null;
  if (scope === "inherit") {
    if (catalog.margin < catalog.min || catalog.margin > catalog.max || selected.some(p => !p.custom)) return null;
    return { scope, products: [...ids], margin: null };
  }
  if (margin === null || selected.every(p => p.custom && p.margin === margin)) return null;
  return { scope, products: [...ids], margin };
}

const pricingArgs = (team: string, change?: Selection) => ({
  p_team: team, p_scope: change?.scope ?? "catalog", p_products: change?.products ?? null, p_margin: change?.margin ?? null,
});

const priceError = "تعذّر تأكيد الأسعار. حدّثي القائمة وراجعي التغيير من جديد.";
export function teamSettings(rpc: Rpc) {
  async function prices(team: string, change?: Selection) {
    const data = await rpc<Catalog>("supervisor_team_pricing", pricingArgs(team, change));
    if (data?.team_id !== team || data.scope !== (change?.scope ?? "catalog") || !data.revision || !Array.isArray(data.products)) {
      throw new Error(priceError);
    }
    return data;
  }
  return {
    catalog: (team: string) => prices(team),
    review: async (team: string, selection: Selection): Promise<PricingReview> => {
      const document = await prices(team, selection);
      const ids = new Set(document.products.map(p => p.id));
      if (document.proposed !== (selection.margin ?? document.margin) || document.products.some(p => p.after == null)
        || (selection.products && (ids.size !== selection.products.length || selection.products.some(id => !ids.has(id))))) {
        throw new Error(priceError);
      }
      return { document, selection };
    },
    apply: async ({ document, selection }: PricingReview) => {
      const receipt = await rpc<{ team_id: string; scope: PriceScope; revision: string; margin: number }>("supervisor_apply_pricing", {
        ...pricingArgs(document.team_id, selection), p_revision: document.revision,
      });
      if (receipt?.team_id !== document.team_id || receipt.scope !== selection.scope
        || receipt.revision !== document.revision || receipt.margin !== document.proposed) throw new Error(priceError);
    },
    requests: async (team: string) => {
      const [limits, session] = await Promise.all([
        rpc<Limits>("supervisor_team_pricing", { ...pricingArgs(team), p_scope: "limits" }),
        rpc<SupervisorSession>("supervisor_session"),
      ]);
      if (limits?.team_id !== team || session?.state !== "active" || !session.teams?.some(t => t.id === team)) {
        throw new Error("تعذّر التحقق من فريقكِ. حدّثي الصفحة وحاولي من جديد.");
      }
      return { limits, requests: session.pending_team_requests ?? [] };
    },
    checkCode: async (team: string, code: string) => {
      const check = await rpc<{ ok: boolean; code: string; error?: string; suggestion?: string }>(
        "supervisor_team_code_check", { p_team: team, p_code: code });
      if (!check?.ok || check.code !== code) {
        throw new Error((check?.error || "الكود غير متاح.") + (check?.suggestion ? " جرّبي " + check.suggestion : ""));
      }
    },
    submit: async (id: string, draft: TeamDraft) => {
      const session = await rpc<SupervisorSession>("supervisor_team_request", {
        p_request: id, p_name: draft.name, p_code: draft.code, p_margin: draft.margin,
      });
      const receipt = session?.pending_team_requests?.find(r => r.id === id && r.name === draft.name && r.join_code === draft.code);
      if (!receipt || !["pending", "approved", "rejected"].includes(receipt.status)) {
        throw new Error("تعذّر تأكيد الطلب. راجعي سجل طلبات الفرق قبل إعادة الإرسال.");
      }
      return receipt;
    },
    blocker: (member: string, order: string) =>
      rpc<BlockingOrder>("supervisor_transfer_order", { p_member: member, p_order: order }),
  };
}
