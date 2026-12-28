import { rpc } from "./api";
import type { WalletStatement } from "./storefront/walletRecords";

export type PickupRecipient = { name: string; phone: string; note: string };
export type PickupSubmission = { id: string; amount: number; area?: string; fee?: number; recipient?: PickupRecipient;
  edit?: { operation: string; revision: number; heldAmount: number } };

export function submitPickup(draft: PickupSubmission) {
  const fields = { p_id: draft.id, p_amount: draft.amount, p_area: draft.area, p_fee: draft.fee,
    p_name: draft.recipient?.name, p_phone: draft.recipient?.phone, p_note: draft.recipient?.note || null };
  return draft.edit
    ? rpc<WalletStatement>("marketer_edit_pickup", { ...fields, p_operation: draft.edit.operation, p_revision: draft.edit.revision })
    : rpc<WalletStatement>("marketer_submit_pickup", fields);
}
export const cancelPickup = (id: string, operation: string, revision: number) =>
  rpc<WalletStatement>("marketer_cancel_pickup", { p_id: id, p_operation: operation, p_revision: revision });

type PickupLookup = WalletStatement & { pickup_legacy_review?: { id: string; kind: "create" | "edit"; operation?: string } };

// A failed read is never a refusal. An old operation can identify the record
// without proving that its original contents matched the saved packet.
export async function pickupResult(draft: PickupSubmission) {
  try {
    const result = await rpc<PickupLookup | null>("pickup_submission_result", { p_packet: draft });
    if (result === null) return null;
    const { pickup_legacy_review: review, ...statement } = result;
    if (!Array.isArray(statement.withdrawals) || !Number.isFinite(statement.balance)) throw Error();
    if (review !== undefined && (!review || review.id !== draft.id || review.kind !== (draft.edit ? "edit" : "create")
      || review.operation !== draft.edit?.operation)) throw Error();
    return { statement, review: !!review };
  } catch {
    throw Error("تعذّر التحقق من طلب القبض السابق. بقي طلبك محفوظاً.");
  }
}
