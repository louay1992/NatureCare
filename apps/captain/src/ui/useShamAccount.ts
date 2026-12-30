// His own Sham Cash account, as the administration wrote it in his file. Read once and kept while the app is open.
import { useEffect, useState } from "react";
import { api } from "../services/api";

export type ShamAccount = { code: string; account_name: string | null };
let known: { value: ShamAccount | null } | null = null, reader = 0;
/** Another captain signs in on this phone: an account that is not his is never shown to a customer. */
export const forgetShamAccount = () => { known = null; reader += 1; };
export function useShamAccount() {
  const [state, setState] = useState(known);
  useEffect(() => {
    let live = true;
    const mine = reader;
    // What was read before stands at once; it is read again, because the administration may have changed it.
    api.paymentAccount().then((value) => { if (mine !== reader) return; known = { value }; if (live) setState(known); }).catch(() => { if (live) setState((was) => was ?? { value: null }); });
    return () => { live = false; };
  }, []);
  return { account: state?.value ?? null, waiting: !state };
}
