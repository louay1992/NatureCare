// A team's limits, its request for another team, and the order that blocks a transfer. Prices are in ../pricing.
import type { Rpc } from "./client";
import type { SupervisorSession } from "./data";
import { normalizeJoinCode } from "./joinCode.ts";
import { latinDigits } from "./register.ts";

export type Limits = { team_id: string; team: string; margin: number; min: number; max: number };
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

export function teamSettings(rpc: Rpc) {
  return {
    requests: async (team: string) => {
      const [limits, session] = await Promise.all([
        rpc<Limits>("supervisor_team_pricing", { p_team: team, p_scope: "limits", p_products: null, p_margin: null }),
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
