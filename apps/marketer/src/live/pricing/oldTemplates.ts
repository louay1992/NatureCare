// The templates the earlier screens kept on this device only, under her account's own key. They move once into her
// account (the server remembers each source, so a second device or a repeated call adds nothing). The device's own copy
// stays where it is. A plan of fixed amounts moves too, kept safe and never offered as a price; a smart curve has no
// tiers of its own to move and stays on the device.
import { vault } from "../vault";
import { oldTemplates } from "./oldTemplatesModel.ts";
import type { OldTemplate } from "./service.ts";

const place = (owner: string) => "personal-prices." + owner;
const mark = (owner: string) => "personal-prices-moved." + owner;

/** Sends what this device still holds, then remembers it was done. A failure is silent: it is tried on the next opening. */
export async function moveOldTemplates(owner: string, send: (items: OldTemplate[]) => Promise<unknown>) {
  const kept = await vault.get<unknown[]>(place(owner));
  const items = oldTemplates(kept);
  if (!items.length) return false;
  const known = items.map(i => i.source).join("|");
  if (await vault.get<string>(mark(owner)) === known) return false;
  await send(items);
  await vault.set(mark(owner), known);
  return true;
}
