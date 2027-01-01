// «كل الأقسام»: every section in one fixed place, whatever stands in his bar, and what waits for him written inside its own cell. Pure.
import { countAr, type CountForms } from "./arabic.ts";
import { matchesEntry } from "./directory.ts";

/** What the app already knows of his day. Nothing here is fetched for the hub. */
export interface HubFacts {
  /** On the road with him now. */ left: number; /** Given to him, not started. */ fresh: number;
  /** Fast orders offered now, the number of the one he took, and whether new ones reach him (not known before the server has answered). */ offers: number; rapid: number; receives?: boolean;
  /** Customers who asked for something from the page of their order. */ follow: number; bags: number; pickups: number; exchanges: number;
  online: boolean; telecom: boolean;
  /** Products with nothing free. */ empty: number; /** Orders held for want of a product. */ holds: number; supply: boolean; peers: boolean; peerWaits: number;
  /** Pieces in the cart, and his own sales not delivered yet. */ cart: number; unsold: number; profit: boolean;
  deposits: number; /** He may take deposits for wallets. */ wallet: boolean;
  shipping: boolean; /** Parcels on their way, and those that wait on him. */ going: number; urgent: number;
  unread: number; update: null | { step: "found" | "loading" | "ready"; percent?: number };
  /** The phone does not let the app notify him. */ noticesOff: boolean;
}
export type HubCell = {
  id: string; name: string; icon: string; /** What it is, for a search and for a screen reader. */ hint: string; words: string;
  /** What waits there; empty when nothing does. */ note: string; /** It is stuck, or waits on him. */ hot: boolean;
  /** Shut now, and why. */ why?: string;
};
export type HubGroup = { title: string; cells: HubCell[] };

const forms = (one: string, two: string, few: string, many: string): CountForms => ({ one, two, few, many });
const LEFT = forms("طلب واحد", "طلبان", "طلبات", "طلباً"), FRESH = forms("طلب جديد", "طلبان جديدان", "طلبات جديدة", "طلباً جديداً");
const BAGS = forms("كيس واحد", "كيسان", "أكياس", "كيساً"), WAITING = forms("زبون ينتظر", "زبونان ينتظران", "زبائن ينتظرون", "زبوناً ينتظر");
const TASKS = forms("مهمة", "مهمتان", "مهام", "مهمة"), EMPTY = forms("صنف بلا متاح", "صنفان بلا متاح", "أصناف بلا متاح", "صنفاً بلا متاح");
const HELD = forms("طلب ينتظر بضاعة", "طلبان ينتظران بضاعة", "طلبات تنتظر بضاعة", "طلباً ينتظر بضاعة"), PEER = forms("عملية تنتظرك", "عمليتان تنتظرانك", "عمليات تنتظرك", "عملية تنتظرك");
const IN_CART = forms("قطعة في السلة", "قطعتان في السلة", "قطع في السلة", "قطعة في السلة"), SOLD = forms("بيع واحد", "بيعان", "مبيعات", "بيعاً");
const DEPOSITS = forms("إيداع ينتظرك", "إيداعان ينتظرانك", "إيداعات تنتظرك", "إيداعاً ينتظرك"), URGENT = forms("طرد ينتظرك", "طردان ينتظرانك", "طرود تنتظرك", "طرداً ينتظرك");
const GOING = forms("طرد في الطريق", "طردان في الطريق", "طرود في الطريق", "طرداً في الطريق"), NOTICES = forms("إشعار جديد", "إشعاران جديدان", "إشعارات جديدة", "إشعاراً جديداً");
const some = (n: number, words: CountForms, before = "") => (n > 0 ? before + countAr(n, words) : "");

const updateNote = (u: HubFacts["update"]) => (!u ? "" : u.step === "found" ? "إصدار جديد" : u.step === "ready" ? "جاهز للتثبيت" : `⁦${Math.round(u.percent ?? 0)}%⁩`);

export function hubGroups(f: HubFacts): HubGroup[] {
  const cell = (id: string, name: string, icon: string, hint: string, words: string, note = "", hot = false, why?: string): HubCell => ({ id, name, icon, hint, words, note, hot: hot && !!note, why });
  const groups: { title: string; cells: (HubCell | false)[] }[] = [
    { title: "العمل", cells: [
      cell("home", "الجولة", "motorcycle", "الزبون الآن وما بعده والإغلاق", "اليوم الرئيسية زبون محطة", some(f.left, LEFT, "بقي ")),
      cell("orders", "الطلبات", "bag", "كل طلباتك وحالاتها", "زبون بحث مؤجل ملغى", some(f.fresh, FRESH)),
      cell("express", "التوصيل السريع", "flash", "عروض بضعف الأجرة، ومتى تصلك", "سريع عرض استقبال مستعجل", f.offers ? "عرض ينتظرك" : f.rapid ? `الطلب ${f.rapid} معك` : f.receives === undefined ? "" : f.receives ? "تصلك العروض" : "متوقف", f.offers > 0),
      cell("follow", "متابعة الزبائن", "replyWait", "من طلب اتصالاً أو موعداً", "رد زبون اتصال موعد اعتراض جاهز", some(f.follow, WAITING), true),
      cell("basket", "تجهيز الأكياس", "pack", "ما يدخل كل كيس", "سلة تجهيز منتجات", some(f.bags, BAGS, "بقي ")),
      cell("withdrawals", "طلبات القبض", "handcash", "نقد تسلّمه لصاحبة الطلب", "سحب قبض مسوقة", f.pickups ? (f.pickups === 1 ? "واحد لم يُدفع" : f.pickups === 2 ? "اثنان لم يُدفعا" : `${f.pickups} لم تُدفع`) : ""),
      cell("exchanges", "التبديل والإرجاع", "swap", "تبديل، واستلام للفحص، وإعادة قطعة", "استبدال مرتجع فحص استرجاع", some(f.exchanges, TASKS) && some(f.exchanges, TASKS) + " بانتظارك"),
      f.telecom && cell("telecom", "خدمات الاتصالات", "phone", "شحن رصيد أو دفع فاتورة", "سيرياتيل ام تي ان انترنت", f.online ? "" : "تحتاج اتصالاً", false, f.online ? undefined : "خدمات الاتصالات تحتاج اتصالاً"),
    ] },
    { title: "المخزون", cells: [
      cell("stock", "المخزون", "boxes", "الموجود والمتاح والجرد", "مستودع كمية عد باركود", some(f.empty, EMPTY), true),
      cell("stock-transfers", "المناقلات", "inbound", "ما يصلك من الشركة", "وارد تحويل شركة استلام"),
      f.peers && cell("peer", "بين الكباتن", "share", "بضاعة أو عهدة، ما يصلك وما ترسله", "كابتن مناقلة تحويل عهدة", some(f.peerWaits, PEER), true),
      cell("stock-invoices", "فواتير المنتجات", "receipt", "فواتيرك وحالتها", "تنزيل"),
      f.supply && cell("supply", "طلب بضاعة", "store", "من مسؤول التوريد", "توريد نقص", some(f.holds, HELD)),
    ] },
    { title: "بيعك الخاص", cells: [
      cell("sale", "بيع خاص", "plus", "بع من مخزونك المتاح", "سلة طلب جديد", some(f.cart, IN_CART)),
      cell("my-sales", "مبيعاتي", "cart", "ما بعته أنت", "بيع", f.unsold ? `${countAr(f.unsold, SOLD)} لم ${f.unsold === 1 ? "يُسلَّم" : f.unsold === 2 ? "يُسلَّما" : "تُسلَّم"}` : ""),
      cell("profits", "أرباحي", "chart", "ربحك من مبيعاتك", "ربح هامش", f.profit ? "" : "الربح متوقف"),
    ] },
    { title: "المال", cells: [
      cell("account", "حسابي", "wallet", "عهدتك وأجورك", "رصيد عهدة"),
      cell("finance-log", "حركات العهدة", "replyHistory", "كل ما دخل وخرج", "سجل حركة"),
      cell("statement", "كشف حسابي", "note", "حسب المدة التي تختارها", "أجور أجوري كشف pdf"),
      f.wallet && cell("invest-deposits", "إيداعات المحفظة", "walletin", "نقد تستلمه ويزيد عهدتك", "ايداع محفظة", some(f.deposits, DEPOSITS), true),
      cell("payment-requests", "تسجيل دفعة", "payout", "تحويل للشركة أو مصروف عمل", "دفعة مصاريف ايصال"),
      cell("incentives", "حوافز التوصيل", "star", "باقتك وما بقي لها", "حافز مكافأة"),
      cell("club-rewards", "جوائز Plus", "gift", "هدايا تسلّمها للمسوّقات", "نادي جائزة هدية NatureCare"),
      cell("round", "إغلاق الجولة", "flag", "كشف يومك وعدّ نقدك", "اقفال اغلاق جولة نقد"),
    ] },
    { title: "الشحن", cells: [
      f.shipping && cell("shipping", "طلبات الشحن", "truck", "ما يذهب إلى المحافظات", "بوليصة شركة طرد", some(f.urgent, URGENT) || some(f.going, GOING), f.urgent > 0),
      f.shipping && cell("shipping-accounts", "حسابات الشحن", "cash", "المقبوض وغير المقبوض", "تسوية شركة"),
    ] },
    { title: "التطبيق", cells: [
      cell("settings", "الإعدادات", "gear", "كل ما يخص شاشتك وعملك", "تفضيلات ضبط", f.noticesOff ? "الإشعارات متوقفة" : "", true),
      cell("notifications", "الإشعارات", "bell", "كل ما وصلك", "التنبيهات جرس", some(f.unread, NOTICES)),
      cell("updates", "تحديث التطبيق", "refresh", "الإصدار الجديد والتنزيل", "اصدار نسخة", updateNote(f.update), !!f.update && f.update.step !== "loading"),
      cell("profile", "بطاقتي", "user", "اسمك وهاتفك ومستودعك", "ملف شخصي حساب"),
    ] },
  ];
  return groups.map((g) => ({ title: g.title, cells: g.cells.filter((c): c is HubCell => !!c) })).filter((g) => g.cells.length > 0);
}

/** The cells that answer a search, in the order they stand. An empty search answers nothing: the groups stand then. */
export function findCells(groups: HubGroup[], query: string): HubCell[] {
  if (!query.trim()) return [];
  return groups.flatMap((g) => g.cells.filter((c) => matchesEntry(query, c.name, c.hint, c.words, g.title)));
}

/** The size of a cell of the hub: its icon, the space beside it and its name are smaller on a narrow phone. */
export const hubCell = (width: number) => (width <= 345 ? { tile: 44, gap: 9, name: 14, side: 28 } : { tile: 50, gap: 12, name: 16, side: 36 });
/** How many cells stand beside each other: two, more on a wide screen, and one where «المناقلات» would break (it is less than five times as wide as its letters are high). */
export function hubColumns(width: number, letters: number) {
  const { tile, gap, name, side } = hubCell(width), least = tile + gap + 4.9 * name * Math.max(1, letters);
  return Math.max(1, Math.min(4, Math.floor((Math.min(width, 760) - side + 12) / (least + 12))));
}
