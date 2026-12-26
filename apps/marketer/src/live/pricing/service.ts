// The pricing calls of «ساعدني» and «قوالبي». Every write answers with the whole desk as the server has it now, and an
// `op` sent again after a lost answer gets the first answer back: nothing is priced twice.
import type { Rpc } from "../supervisor/client";
import { checkSellerDesk, checkTeamDesk, expected, sameTiers, teamDesk, teamRule, TEAM_LIMITS, type Desk, type Outcome, type SellerDesk, type TeamBook,
  type Releases, type Tiers } from "./desk.ts";
import { savedBandRule, type PinChange, type PricingBook } from "../supervisor/pricing.ts";

export type Taken = { id: string; name: string; version: number };
/** Why a write waits for her. Nothing was written, except with `ok`. */
export type Answer = {
  status: "ok" | "changed" | "limits" | "nothing" | "template_changed" | "template_gone" | "name_taken" | "auto_active" | "auto_replace";
  released?:number;changed_products?:number;count?: number; ticket?: string | null; saved?: boolean; replayed?: boolean; reason?: "plan" | "template" | "prices";
  tiers?: { tier: number; min?: number; max: number }[]; template?: Taken; restored?: number; kept?: number;
};
/** A template's new content. `id` is chosen on the device, so the same save sent twice is one template. */
export type Save = { id: string; name: string; version?: number | null; replace?: string };
export type Apply = { releases?:Releases; op: string; plan: Tiers; base: string | null; template?: { id: string; version: number } | null; save?: Save | null; outcome: Outcome };
export type Removal = { id: string; version: number; stopAuto?: boolean };
export type OldTemplate = { source: string; kind: "percent" | "amount"; name: string } & Tiers;

export type Backend<Data> = {
  read: () => Promise<Data>;
  apply: (data: Data, desk: Desk, request: Apply) => Promise<Data & Answer>;
  save: (data: Data, desk: Desk, plan: Tiers, save: Save) => Promise<Data & Answer>;
  remove: (template: Removal) => Promise<Data & Answer>;
};

export type SellerBackend = Backend<SellerDesk> & {
  item: (p:Record<string,unknown>)=>Promise<SellerDesk & Answer>;
  undo: (ticket: string, op: string) => Promise<SellerDesk & Answer>;
  pin: (ids: string[], pinned: boolean) => Promise<SellerDesk>;
  move: (items: OldTemplate[]) => Promise<SellerDesk & Answer>;
  auto: (p: { active: boolean; template?: { id: string; version: number }; replace?: string }) => Promise<SellerDesk & Answer>;
};

export function sellerBackend(rpc: Rpc): SellerBackend {
  const checked = <T extends SellerDesk>(d: T) => { checkSellerDesk(d); return d; };
  const call = async <T extends SellerDesk>(name: string, args?: Record<string, unknown>) => checked(await rpc<T>(name, args));
  type Reply = SellerDesk & Answer;
  return {
    // With «new products» on, opening her prices also prices what is due for her (the scheduled job may be off). A failure of
    // that is no failure of the read: it is tried again at her next visit.
    read: async () => {
      const desk = await call<SellerDesk>("seller_pricing_desk");
      return desk.auto?.active ? call<SellerDesk>("seller_auto_run").catch(() => desk) : desk;
    },
    apply: (_, desk, { op, plan, base, template, save, outcome, releases }) => {
      const own = desk.plans.find(p => p.key === base);
      return call<Reply>("seller_apply_plan", { p: { op, ...(releases&&{release_pins:releases}), plan, base: base === null ? null : Number(base), slot: !template && sameTiers(own, plan) ? Number(base) : null,
        template: template ?? null, scope: desk.scope || null, ...(desk.includeCustom && {include_custom:true}), expect: expected(outcome), save: save ?? null } });
    },
    save: (_, _desk, plan, save) => call<Reply>("seller_pricing_template", { p: { action: "save", ...save, ...plan } }),
    remove: ({ id, version, stopAuto }) => call<Reply>("seller_pricing_template", { p: { action: "delete", id, version, ...(stopAuto && { stop_auto: true }) } }),
    item: p=>call<Reply>("seller_save_item_choice",{p}),
    undo: (ticket, op) => call<Reply>("seller_undo_pricing", { p_ticket: ticket, p_op: op }),
    pin: (ids, pinned) => call<SellerDesk>("seller_pin_prices", { p_products: ids, p_pinned: pinned }),
    move: items => call<Reply>("seller_pricing_template", { p: { action: "import", items } }),
    auto: p => call<Reply>("seller_auto_pricing_set", { p }),
  };
}

export type TeamBackend = Backend<TeamBook> & { pin: (book: TeamBook, change: PinChange) => Promise<TeamBook> };

/** Every call names its team, and an answer for another one is dropped as a failure. */
export function teamBackend(rpc: Rpc, team: string): TeamBackend {
  const call = async <T extends TeamBook>(name: string, args: Record<string, unknown> = {}) => {
    const book = await rpc<T>(name, { p_team: team, ...args });
    if (book?.team_id !== team || !book.revision || !Array.isArray(book.products) || !Array.isArray(book.catalog?.products)) {
      throw new Error("تعذّر التحقق من فريق التسعير. حدّثي الأسعار.");
    }
    checkTeamDesk(book);
    // A plan of the administration that moved since: the rates stay hers, under her own name for them.
    return { ...book, library: book.library.map(t => t.rule.kind === "bands" ? { ...t, rule: savedBandRule(t.rule, book) } : t) };
  };
  type Reply = TeamBook & Answer;
  const rule = (book: TeamBook, desk: Desk, plan: Tiers) => {
    if (String(plan.limits) !== String(TEAM_LIMITS)) throw new Error("راجعي نسب الشرائح");
    return teamRule(teamDesk(book, desk.scope), plan.values);
  };
  return {
    read: () => call<TeamBook>("supervisor_pricing_desk"),
    apply: (book, desk, { op, plan, base, template, save, outcome, releases }) => call<Reply>("supervisor_apply_rates", { p: { op, ...(releases&&{release_pins:releases}), rule: rule(book, desk, plan), base,
      category: desk.scope || null, revision: book.revision, count: outcome.count, template: template ?? null, save: save ?? null } }),
    save: (book, desk, plan, save) => call<Reply>("supervisor_pricing_template", { p: { action: "save", ...save, category: desk.scope || null, rule: rule(book, desk, plan) } }),
    // The older call answers with the prices alone: the templates and what was applied last are not its business.
    pin: async (book, change) => {
      const next = await rpc<PricingBook>("supervisor_pricing_preference", { p_team: team, p_change: change, p_revision: book.revision });
      if (next?.team_id !== team || !next.revision || !Array.isArray(next.products) || !Array.isArray(next.locked_categories)) {
        throw new Error("تعذّر التحقق من فريق التسعير. حدّثي الأسعار.");
      }
      return { ...book, ...next };
    },
    remove: ({ id, version }) => call<Reply>("supervisor_pricing_template", { p: { action: "delete", id, version } }),
  };
}
