// The investment calls, as named in docs/investment/server-contract.md (section 3). Every write takes the UUID the
// caller made once for that intent; repeating it returns the stored result and writes nothing.
import { client, requestRpc, rpc, ServerError } from "../api";
import { failedGate, readGate, type Gate } from "./gate";
import { vault } from "../vault";
import { courierRecovery } from "./courierRecovery";
import { PROOF_BUCKET } from "./rules";
import type {
  BasketList, BasketPreview, BasketResult, Campaign, CampaignList, CollectivePreview, Deposit, DepositList, DepositOptions, Direction, EntryDetail,
  Position, PositionList, ProductList, SelectedPreview, Statement, StatementFilter, TransferPreview, TransferReceipt,
} from "./types";

/** `invest_home()`, read as the gate: a missing function or a switched-off section is «off», never an error. */
export async function readHome(): Promise<Gate> {
  try {
    const { data, error, status } = await requestRpc("invest_home");
    if (error) return failedGate({ code: error.code, status, message: error.message, connection: !status || status >= 500 || status === 408 || status === 429 });
    return readGate(data);
  } catch {
    return failedGate({ connection: true });
  }
}

export const investApi = {
  statement: (filter: StatementFilter, offset: number, limit = 30) => rpc<Statement>("invest_statement", { p_filter: filter, p_offset: offset, p_limit: limit }),
  entry: (id: string) => rpc<EntryDetail>("invest_entry", { p_id: id }),

  transferPreview: (direction: Direction, amount: number) => rpc<TransferPreview>("invest_transfer_preview", { p_direction: direction, p_amount: amount }),
  transfer: (id: string, direction: Direction, amount: number) => rpc<TransferReceipt>("invest_transfer", { p_id: id, p_direction: direction, p_amount: amount }),
  transferReceipt: (id: string) => rpc<TransferReceipt>("invest_transfer_receipt", { p_id: id }),

  closeTransferAttempt: (id: string, direction: Direction, amount: number) =>
    rpc<TransferReceipt | { closed: true; id: string; direction: Direction; amount: number }>(
      "invest_close_transfer_attempt", { p_id: id, p_direction: direction, p_amount: amount }),

  depositOptions: () => rpc<DepositOptions>("invest_deposit_options"),
  cashDeposit: (id: string, amount: number, area: string, name: string, phone: string, note: string | null) =>
    rpc<Deposit>("invest_cash_deposit_submit", { p_id: id, p_amount: amount, p_area: area, p_name: name, p_phone: phone, p_note: note }),
  shamcashStart: (id: string, amount: number) => rpc<Deposit>("invest_shamcash_start", { p_id: id, p_amount: amount }),
  shamcashSubmit: (id: string, revision: number, reference: string, amount: number, proof: string | null) =>
    rpc<Deposit>("invest_shamcash_submit", { p_id: id, p_revision: revision, p_reference: reference, p_amount: amount, p_proof: proof }),
  depositCancel: (id: string, reason: string) => rpc<Deposit>("invest_deposit_cancel", { p_id: id, p_reason: reason }),
  deposits: (state: "open" | "done", offset: number) => rpc<DepositList>("invest_deposits", { p_state: state, p_offset: offset }),
  deposit: (id: string) => rpc<Deposit>("invest_deposit", { p_id: id }),

  products: () => rpc<ProductList>("invest_products"),
  selectedPreview: (product: string, pieces: number) => rpc<SelectedPreview>("invest_selected_preview", { p_product: product, p_pieces: pieces }),
  selectedConfirm: (id: string, product: string, pieces: number, terms: string) =>
    rpc<Position>("invest_selected_confirm", { p_id: id, p_product: product, p_pieces: pieces, p_terms: terms }),

  positions: (state: "active" | "done", offset: number) => rpc<PositionList>("invest_positions", { p_state: state, p_offset: offset }),
  position: (id: string) => rpc<Position>("invest_position", { p_id: id }),

  campaigns: () => rpc<CampaignList>("invest_campaigns"),
  campaign: (id: string) => rpc<Campaign>("invest_campaign", { p_id: id }),
  collectivePreview: (campaign: string, shares: number) => rpc<CollectivePreview>("invest_collective_preview", { p_campaign: campaign, p_shares: shares }),
  collectiveSubscribe: (id: string, campaign: string, shares: number, revision: number) =>
    rpc<Position>("invest_collective_subscribe", { p_id: id, p_campaign: campaign, p_shares: shares, p_revision: revision }),
  collectiveCancel: (position: string, request: string, reason: string) =>
    rpc<Position>("invest_collective_cancel", { p_position: position, p_request: request, p_reason: reason }),

  baskets: () => rpc<BasketList>("invest_baskets"),
  basketPreview: (basket: string) => rpc<BasketPreview>("invest_basket_preview", { p_basket: basket }),
  basketConfirm: (id: string, basket: string, revision: number, terms: string[]) =>
    rpc<BasketResult>("invest_basket_confirm", { p_id: id, p_basket: basket, p_revision: revision, p_terms: terms }),
};

/** Uploads a transfer proof to her own folder of the private bucket. Lost connection is not definitive: she can retry. */
export async function uploadProof(path: string, bytes: ArrayBuffer, mime: string): Promise<string> {
  let result;
  try {
    result = await client.storage.from(PROOF_BUCKET).upload(path, bytes, { contentType: mime, upsert: false });
  } catch {
    throw new ServerError("تعذّر رفع الصورة. تحققي من الإنترنت وأعيدي المحاولة.", false, true);
  }
  if (result.error) throw new ServerError("تعذّر رفع الصورة. أعيدي المحاولة أو أرسلي الطلب دونها.", false, false);
  return result.data.path;
}

// Both entry points use the same financial destination for marketers and supervisors. Captain dispatch remains the existing queue.
export const financialCourier = {
  recovery: courierRecovery(vault, async id => {
    try {
      const row = await investApi.deposit(id);
      if (!row?.financial || row.channel !== "captain_cash") throw Error("راجعي سجل الإيداع.");
      return row;
    } catch (e) {
      if (e instanceof ServerError && e.definitive && e.code === "P0001" && /^الطلب غير موجود[.]?$/.test(e.message)) return null;
      throw e;
    }
  }),
  async read() {
    const { cash, open } = await investApi.depositOptions();
    const pending = open.cash ? (await investApi.deposits("open", 0)).rows.find(item => item.channel === "captain_cash") : undefined;
    if (open.cash && !pending) throw Error("راجعي طلبات الإيداع");
    return { cash, pending };
  },
  save: (id: string, amount: number, area: string, name: string, phone: string, note: string | null, revision?: number) =>
    rpc<Deposit>("financial_cash_deposit", { p_id: id, p_amount: amount, p_area: area, p_name: name, p_phone: phone, p_note: note, p_revision: revision ?? null }),
  cancel: investApi.depositCancel,
};

/** A short-lived address for a file of the private bucket she may read (the channel's QR image, her own proof).
 * Null when it cannot be made: the screen then simply has no picture, and the code stays the way to pay. */
export async function signedProofUrl(path: string, seconds = 600): Promise<string | null> {
  if (!path || /^[a-z]+:/i.test(path) || path.includes("..")) return null;
  try {
    const result = await client.storage.from(PROOF_BUCKET).createSignedUrl(path, seconds);
    return result.error ? null : result.data.signedUrl;
  } catch { return null; }
}
