// What a products' invoice says about itself, in the captain's words, on every page that lists one.
import type { LeafTone } from "@naturecare/ui";
import type { InvoiceStatus } from "../domain/inventory";

export function invoiceWord(x: { status: InvoiceStatus }): { icon: string; tone: LeafTone; short: string; title: string } {
  return x.status === "approved" ? { icon: "checkc", tone: "good", short: "معتمدة", title: "معتمدة، ودخلت مخزونك" }
    : x.status === "rejected" ? { icon: "xc", tone: "bad", short: "مرفوضة", title: "رفضتها الإدارة" }
      : { icon: "hourglass", tone: "info", short: "بانتظار الاعتماد", title: "بانتظار اعتماد الإدارة" };
}
