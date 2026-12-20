import { useEffect, useMemo, useState } from "react";
import { loadWallet } from "./account";
import { loadProgramme, type Programme } from "./programme";
import type { WalletStatement } from "./storefront/walletRecords";
export type Overview = { wallet?: WalletStatement | null; programme?: Programme | null; walletError: boolean; pointsError: boolean; loading: boolean };
/** Her balance and NatureCare Plus for the home and account screens. Each re-reads with its own lane (workspaceSync.ts):
 *  the wallet with `wallet`, Plus with `club` (marketer_club_refresh also sweeps vouchers and expiries); both move with
 *  every sync (an event or the 15-minute safety cycle), never on a timer of their own. Opening Plus reads it itself. Both
 *  are read once on mount. */
export function useOverview(wallet: number, club: number = wallet) {
  const [state, setState] = useState<Overview & { walletRead: boolean; pointsRead: boolean }>({ loading: true, walletError: false, pointsError: false, walletRead: false, pointsRead: false });
  useEffect(() => {
    let active = true;
    void loadWallet().then((value) => ({ ok: true as const, value }), () => ({ ok: false as const })).then((result) => {
      if (!active) return;
      setState((previous) => ({ ...previous, wallet: result.ok ? result.value : previous.wallet, walletError: !result.ok, walletRead: true }));
    });
    return () => { active = false; };
  }, [wallet]);
  useEffect(() => {
    let active = true;
    void loadProgramme().then((value) => ({ ok: true as const, value }), () => ({ ok: false as const })).then((result) => {
      if (!active) return;
      setState((previous) => ({ ...previous, programme: result.ok ? result.value : previous.programme, pointsError: !result.ok, pointsRead: true }));
    });
    return () => { active = false; };
  }, [club]);
  return useMemo<Overview>(() => {
    const { walletRead, pointsRead, ...overview } = state;
    return { ...overview, loading: !walletRead || !pointsRead };
  }, [state]);
}
