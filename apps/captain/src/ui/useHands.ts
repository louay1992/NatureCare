// What he wrote or saw at each customer (../domain/stop), kept encrypted on this phone for his account: he may close the app between the money
// and the hand-over, and find his figures where he left them.
import { useEffect, useMemo, useRef, useState } from "react";
import { keepHands, type Hand, type Hands } from "../domain/stop";
import type { Order } from "../domain/types";
import { accountNotes } from "../services/accountNotes";

const NAME = "at-customer", NONE: Hand = {};
export type HandBook = { all: Hands; of: (id: string) => Hand; set: (id: string, patch: Partial<Hand>) => void; drop: (id: string) => void };

export function useHands(owner: string | undefined, orders: Order[] | undefined): HandBook {
  const [book, setBook] = useState<{ owner?: string; hands: Hands }>({ hands: {} }), now = useRef(book), first = useRef(orders), ready = !!orders;
  useEffect(() => { first.current = orders; });
  useEffect(() => {
    if (!owner || !ready) return;
    let live = true;
    void accountNotes.read<Hands>(owner, NAME).then((saved) => {
      if (!live) return;
      // What he wrote while it was being read is the newer.
      const hands = { ...keepHands(saved ?? {}, first.current ?? []), ...(now.current.owner === owner ? now.current.hands : {}) };
      now.current = { owner, hands };
      setBook(now.current);
    });
    return () => { live = false; };
  }, [owner, ready]);
  const mine = book.owner === owner ? book.hands : null;
  return useMemo(() => {
    const all = mine ?? {};
    const put = (change: (hands: Hands) => Hands) => {
      if (!owner) return;
      const hands = change(now.current.owner === owner ? now.current.hands : {});
      now.current = { owner, hands };
      setBook(now.current);
      accountNotes.write(owner, NAME, Object.keys(hands).length ? hands : null);
    };
    return {
      all, of: (id) => all[id] ?? NONE,
      set: (id, patch) => put((hands) => {
        const next = Object.fromEntries(Object.entries({ ...hands[id], ...patch }).filter(([, value]) => value !== undefined)) as Hand, rest = { ...hands };
        if (Object.keys(next).length) rest[id] = next; else delete rest[id];
        return rest;
      }),
      drop: (id) => put((hands) => { const rest = { ...hands }; delete rest[id]; return rest; }),
    };
  }, [mine, owner]);
}
