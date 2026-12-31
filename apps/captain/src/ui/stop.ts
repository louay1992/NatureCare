// What the page of one order is given: the order as it stands now, what is known about it, and the ways out of it. Its two faces, the customer's
// screen and its small windows all read from this one thing, so they never disagree.
import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import type { NameParts } from "@naturecare/ui";
import type { Bag } from "../domain/bags";
import type { Won } from "../domain/fast";
import type { Act, Known } from "../domain/stand";
import type { Bagged, Gate, Hand } from "../domain/stop";
import type { Item, Order, OrderEvent, OutgoingHandoff, PendingEdit, PriceRequest } from "../domain/types";

export type Face = "order" | "customer";
/** A delivery that went through while the page was open. */
export type Done = { /** What he owed before it, when it was known. */ was?: number; change: number; at: string; /** A fast order that came in time. */ won?: Won };
export type ShamAccount = { code: string; account_name: string | null };
export type StopGo = {
  close: () => void; /** To the round, to close it. */ closing: () => void; menu: () => void; call: () => void; whatsapp: () => void; map: () => void; eta?: () => void; code: () => void; act: (act: Act) => void;
  /** The app's own sheet of results. */ result: () => void; postpone: () => void; edit: () => void; price: (mode: "request" | "direct") => void; plan: () => void; give: () => void; decide: () => void; /** What came of a call that was due. */ outcome: () => void; reply: (start?: "settle") => void; publicNote: () => void; ack: () => Promise<unknown>;
  payment: (kind: "confirm" | "method") => void; stock: () => void; sources: () => void; withdrawGive: (id: string) => void; withdrawEdit: (id: string) => void; ask: (url: string) => void; share: () => void; copy: (text: string, word: string) => void;
  /** Another order of his. */ open: (order: Order, face?: Face) => void; /** The order he read is the order as it is. */ read: () => Promise<unknown>;
  /** The ordinary amount of a fast order whose time ended. */ settle: () => void; fill: () => void; takeOut: () => void; check: () => void;
};
export type Stop = {
  order: Order; face: Face; onFace: (face: Face) => void; /** On an open phone it stands beside the list without his having opened it: there is no way back from it. */ settled?: boolean; known: Known; gate: Gate; bagged: Bagged; bag: Bag; /** The other bag with nearly the same name. */ twin?: Order;
  names: (order: Order) => NameParts | string; area?: string; province?: string; money: (n: number) => string; now: number; readonly: boolean; /** Something else is being saved. */ busy: boolean;
  /** He keeps amounts to himself, and this one he has not asked to see. */ hide: boolean; onShow: (shown: boolean) => void; /** He asked to see it here. */ shown: boolean;
  hand: Hand; onHand: (patch: Partial<Hand>) => void; sending: "" | "busy" | "checking"; problem: string; done?: Done;
  /** What happened to it until now, read from the server. This and the next are the same functions at every drawing. */ history: (order: string) => Promise<OrderEvent[]>;
  /** His own Sham Cash account, as the administration wrote it in his file. */ account: () => Promise<ShamAccount | null>;
  picture: (item: Item) => { uri: string; mismatch: boolean } | null; stock: (item: Item) => number | undefined; strip: ReactNode; /** What he did is kept for this many orders of his round. */ count: { done: number; all: number };
  next?: Order; nextLine: (order: Order) => ReactNode; price?: PriceRequest; give?: OutgoingHandoff; pendingEdit?: PendingEdit; twins: number[]; mine: (no: number) => Order | undefined; canPrice: boolean; /** When the copy he reads was fetched. */ savedAt?: string | number;
  /** The order changed before his eyes, and nobody said who changed it: its amount until then, and how it was paid when that changed. */ moved?: { was: number; pay?: string };
  /** A fast order that has lost its time. */ slow?: boolean; /** Its amount is being put right. */ settling?: boolean; /** The place the customer sent from his page. */ point?: string;
  /** Its last button as he likes it: held, dragged or pressed. */ hold: ReactNode; sun: boolean; onSun: () => void; go: StopGo;
};
const Here = createContext<Stop | null>(null);
export const StopProvider = Here.Provider;
export function useStop(): Stop {
  const stop = useContext(Here);
  if (!stop) throw new Error("useStop outside of an order's page");
  return stop;
}
