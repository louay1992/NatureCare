// Personal purchases from the balance (#91) follow the administration switch (personal_orders_enabled, read through
// personal_order_context). A purchase still held from the balance stays reachable so its owner can follow or cancel it.
export type PersonalAccess = { enabled?: boolean | null; held?: number | string | null };
export function personalShopOpen(context?: PersonalAccess | null) {
  return !!context && (context.enabled === true || Number(context.held) > 0);
}
export const personalUnavailable = "الشراء من الرصيد غير متاح حالياً.";
/** A server without the personal-order functions answers PGRST202 (404): never show PostgREST's English text. */
export function personalMissing(error?: { code?: string; status?: number } | null) {
  return !!error && (error.code === "PGRST202" || error.status === 404);
}

/** A supervisor can use the shared cart only with her own active team context.
 * Held purchases must still be reachable with the buying switch off. */
export function personalCartAccess(context?: { role: string; team_id?: string | null } | null, supervisorBuild = false) {
  return supervisorBuild ? context?.role === "supervisor" && !!context.team_id : context?.role === "marketer";
}
