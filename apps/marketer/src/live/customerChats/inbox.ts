// «محادثات الزبائن»: the list of a seller's conversations as the server gives it (docs/customer-chat-contract.md), merged
// from its deltas. Pure: tests/customer-chats.test.ts.
import type { ChatProduct } from "@naturecare/ui/src/chat/thread";
import { foldArabic } from "../../../../../packages/naturecare-ui/src/place.ts";

export type InboxRoom = {
  id: string; name: string; seq: number; unread: number; at: string | null; can_send: boolean;
  last: { mine: boolean; body: string; product: string | null } | null;
};
export type InboxAnswer =
  | { ok: true; live: boolean; topic: string | null; seq: number; unread: number; rooms: InboxRoom[]; more: boolean; delta: boolean }
  | { ok: false; code: string };
export type Inbox = { rooms: InboxRoom[]; unread: number; more: boolean };

const newest = (a: InboxRoom, b: InboxRoom) => (b.at ?? "").localeCompare(a.at ?? "") || b.id.localeCompare(a.id);

/** A whole page replaces the list; a delta puts the rooms that changed in their place, by the last message. */
export function mergeInbox(held: Inbox | null, answer: Extract<InboxAnswer, { ok: true }>): Inbox {
  if (!held || !answer.delta) return { rooms: [...answer.rooms].sort(newest), unread: answer.unread, more: answer.more };
  const by = new Map(held.rooms.map((r) => [r.id, r]));
  for (const room of answer.rooms) by.set(room.id, room);
  return { rooms: [...by.values()].sort(newest), unread: answer.unread, more: held.more };
}
/** Older conversations under the ones already here. */
export function olderInbox(held: Inbox, answer: Extract<InboxAnswer, { ok: true }>): Inbox {
  const known = new Set(held.rooms.map((r) => r.id));
  return { ...held, rooms: [...held.rooms, ...answer.rooms.filter((r) => !known.has(r.id))].sort(newest), more: answer.more };
}
/** Read here: the row and the badge say so before the server answers. */
export function readInbox(held: Inbox, room: string): Inbox {
  const row = held.rooms.find((r) => r.id === room);
  if (!row?.unread) return held;
  return { ...held, unread: Math.max(0, held.unread - 1), rooms: held.rooms.map((r) => (r === row ? { ...r, unread: 0 } : r)) };
}
/** The row's last line: whose words, or the product's card alone. */
export function lastLine(room: InboxRoom): string {
  if (!room.last) return "";
  const said = room.last.body.trim() || (room.last.product ? `منتج: ${room.last.product}` : "");
  return room.last.mine ? `أنتِ: ${said}` : said;
}
/** «زبونة واحدة تنتظر ردك». */
export function waitingText(n: number): string {
  if (n <= 0) return "";
  if (n === 1) return "محادثة واحدة فيها رسائل جديدة";
  if (n === 2) return "محادثتان فيهما رسائل جديدة";
  return `${n} ${n % 100 >= 3 && n % 100 <= 10 ? "محادثات" : "محادثة"} فيها رسائل جديدة`;
}

// ---- What she can send: her published store as her customers read it.
type OwnMedia = { kind: string; url: string; thumb?: string | null };
type OwnOption = { id: string; value: string; price: number | null; media?: OwnMedia[]; available?: boolean };
type OwnProduct = { id: string; name: string; media?: OwnMedia[]; tags?: string[]; price: number | null; available?: boolean; options?: OwnOption[] };
type OwnOffer = { product_id: string; kind: string; discount_type?: string | null; discount_value?: number | null; ends_at?: string | null };
export type OwnStore = { status: string; products?: OwnProduct[]; offers?: OwnOffer[] };
export type StoreCard = { product: ChatProduct; options: ChatProduct[]; available: boolean; key: string };

/** Letters compared alike: no diacritics, the forms of alef, yeh and teh marbuta, small Latin. */
export const searchKey = (text: string) => foldArabic(text).folded.toLowerCase();
const picture = (media: OwnMedia[] | undefined) => { const m = media?.find((x) => x.kind === "image" || x.kind === "panorama") ?? media?.find((x) => x.thumb); return m ? m.thumb || (m.kind === "video" ? null : m.url) : null; };

/** Her cards, each with the price a customer pays now (her own live discount taken off, as the store shows it). The
 *  server puts its own price on the message when it is sent. */
export function cardsOf(store: OwnStore, now = Date.now()): StoreCard[] {
  return (store.products ?? []).map((p) => {
    const offer = (store.offers ?? []).find((o) => o.product_id === p.id && o.kind === "discount" && (!o.ends_at || Date.parse(o.ends_at) > now));
    const pays = (price: number | null) => (price == null || !offer ? price
      : Math.max(0, price - (offer.discount_type === "percent" ? Math.round(price * (offer.discount_value ?? 0)) / 100 : offer.discount_value ?? 0)));
    const options = (p.options ?? []).map((o): ChatProduct => ({ product_id: p.id, option_id: o.id, name: p.name, option: o.value, image: picture(o.media) ?? picture(p.media), price: pays(o.price ?? p.price), from: false }));
    const product: ChatProduct = { product_id: p.id, option_id: null, name: p.name, option: null, image: picture(p.media), price: pays(p.price), from: new Set(options.map((o) => o.price)).size > 1 };
    return { product, options, available: p.available !== false, key: searchKey([p.name, ...(p.tags ?? []), ...options.map((o) => o.option ?? "")].join(" ")) };
  });
}
