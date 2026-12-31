// What he began with another captain and did not send: one draft of what he gives, one of what he asks for. Both stand encrypted on this phone
// under his own account, and a write that ends after he signed out leaves nothing behind.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { client } from "../services/api";
import { vault } from "../services/vault";
import { peerDraftKey, restorePeerDraft, stockRequestDraftKey, type PeerDraft, type SavedPeerDraft, type StockRequestProduct } from "../domain/peer-transfers";

export type PendingRequest = { id: string; request: string; payload: Record<string, unknown> };
export type SavedRequest = { schema: 1; owner: string; draft: PeerDraft; selected: StockRequestProduct[]; pending?: PendingRequest; /** Whom he asks: the draft itself holds only the captain's number. */ provider?: string };

/** Reads one stored request as carefully as an operation: only this account's, only what was really a request. */
export function restoreRequest(value: SavedRequest | null | undefined, owner: string): SavedRequest | null {
  if (!value) return null;
  const restore = restorePeerDraft(JSON.stringify({ schema: value.schema, owner: value.owner, draft: value.draft }), owner);
  if (!restore || restore.draft.kind !== "stock") return null;
  const { draft } = restore, sent = value.pending;
  return {
    schema: 1, owner, draft, selected: Array.isArray(value.selected) ? value.selected.filter((x) => x && typeof x.id === "string" && typeof x.name === "string") : [], ...(typeof value.provider === "string" ? { provider: value.provider } : {}),
    ...(sent && sent.id === draft.id && sent.request === draft.request && sent.payload && typeof sent.payload === "object" ? { pending: sent } : {}),
  };
}

export function usePeerDrafts(owner: string) {
  const [kept, setKept] = useState<{ owner: string; deal: SavedPeerDraft | null; ask: SavedRequest | null }>(), writes = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    let live = true;
    const read = async () => {
      if (!owner) return { deal: null, ask: null };
      const [deal, ask] = await Promise.all([vault.get<SavedPeerDraft>(peerDraftKey(owner)).catch(() => null), vault.get<SavedRequest>(stockRequestDraftKey(owner)).catch(() => null)]);
      return { deal: restorePeerDraft(deal ? JSON.stringify(deal) : null, owner), ask: restoreRequest(ask, owner) };
    };
    void read().then((x) => { if (live) setKept({ owner, ...x }); });
    return () => { live = false; };
  }, [owner]);
  // One after the other, so an older write never lands on a newer one.
  const keep = useCallback((key: string, value: unknown) => {
    const next = writes.current.catch(() => {}).then(async () => {
      const mine = async () => (await client.auth.getSession()).data.session?.user.id === owner && !(await vault.get("logged-out"));
      if (!owner || !(await mine())) throw Error("تغيّر حساب الدخول. افتح العملية من الحساب الحالي.");
      if (value) await vault.set(key, value); else await vault.remove(key);
      // A logout during encryption must not resurrect an account's private cache after clearAccount().
      if (!(await mine())) await vault.remove(key);
    });
    writes.current = next;
    return next;
  }, [owner]);
  const keepDeal = useCallback((value: SavedPeerDraft | null) => { setKept((old) => old && { ...old, deal: value }); return keep(peerDraftKey(owner), value); }, [keep, owner]);
  const keepAsk = useCallback((value: SavedRequest | null) => { setKept((old) => old && { ...old, ask: value }); return keep(stockRequestDraftKey(owner), value); }, [keep, owner]);
  const ready = kept?.owner === owner;
  return useMemo(() => ({ ready, deal: ready ? kept.deal : null, ask: ready ? kept.ask : null, keepDeal, keepAsk }), [ready, kept, keepDeal, keepAsk]);
}
