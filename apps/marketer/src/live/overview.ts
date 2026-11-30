import { useEffect, useState } from "react";
import { loadWallet } from "./account";
import { loadProgramme, type Programme } from "./programme";
import type { WalletStatement } from "./storefront/walletRecords";
export type Overview = { wallet?: WalletStatement | null; programme?: Programme | null; walletError: boolean; pointsError: boolean; loading: boolean };
export function useOverview(revised: number) {
  const [state, setState] = useState<Overview>({ loading: true, walletError: false, pointsError: false });
  useEffect(() => {
    let active = true;
    void Promise.allSettled([loadWallet(), loadProgramme()]).then(([wallet, points]) => {
      if (!active) return;
      setState((previous) => ({
        wallet: wallet.status === "fulfilled" ? wallet.value : previous.wallet,
        programme: points.status === "fulfilled" ? points.value : previous.programme,
        walletError: wallet.status === "rejected", pointsError: points.status === "rejected", loading: false,
      }));
    });
    return () => { active = false; };
  }, [revised]);
  return state;
}
