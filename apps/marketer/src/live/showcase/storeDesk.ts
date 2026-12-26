// What every desk of the store works with: her draft and the products it may name. Built once per state by ShowcaseScreen.
import type { ShowcaseDraft, ShowcaseLine } from "@naturecare/ui/src/showcase";
import type { Place, Product } from "../model";
import { hiddenNote, MISSING, type PickRow } from "./pickerModel.ts";

export type Say = { ok: boolean; title: string; message?: string; undo?: () => void };
export type StoreDesk = {
  draft: ShowcaseDraft; rows: PickRow[]; byId: ReadonlyMap<string, PickRow>; categories: Place[];
  hideAmounts: boolean; offline?: boolean;
  /** An amount with its currency, or dots while she hides amounts. */
  money: (amount: number) => string;
  /** Saves the draft; nothing reaches a customer before «نشر التغييرات». */
  commit: (draft: ShowcaseDraft | ((now: ShowcaseDraft) => ShowcaseDraft)) => void;
  say: (said: Say) => void;
  /** To the products gallery, the one place a price is set. */
  onPrice: (id: string) => void;
};

export const nameOf = (desk: Pick<StoreDesk, "byId">, id: string) => desk.byId.get(id)?.name ?? MISSING;
export const cardIn = (desk: Pick<StoreDesk, "byId">, id: string): Product | undefined => desk.byId.get(id)?.card;
export const lineIn = (desk: Pick<StoreDesk, "byId">, id: string): ShowcaseLine | undefined => desk.byId.get(id)?.line;
/** Why customers do not see a product she placed: gone from the catalogue, hidden, or without a price. "" when they do. */
export const placeNote = (desk: Pick<StoreDesk, "byId">, id: string) => {
  const row = desk.byId.get(id);
  return row ? hiddenNote(row) : "لا يراه زبائنكِ. أزيليه أو استبدليه";
};
