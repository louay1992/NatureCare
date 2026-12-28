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

// A failed read is never a definitive refusal of an earlier debit. Keep the saved
// packet until a receipt, or an explicit retry using that exact packet, resolves it.
export async function pickupResult(draft: PickupSubmission) {
  try {
    const statement = await rpc<WalletStatement | null>("pickup_submission_result", { p_packet: draft });
    if (statement === null) return null;
    if (!Array.isArray(statement.withdrawals) || !Number.isFinite(statement.balance)) throw Error();
    return statement;
  } catch {
    throw Error("تعذّر التحقق من طلب القبض السابق. بقي طلبك محفوظاً.");
  }
}
