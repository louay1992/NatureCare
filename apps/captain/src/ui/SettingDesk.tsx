// What every setting is made of: the draft it writes in, the name of a setting with its golden leaf while the choice is not kept, a switch on a
// line, a choice of a few words. The pages and the search show the same parts (SettingBlocks).
import React, { createContext, useContext } from "react";
import { View } from "react-native";
import { L, Petal, Row, Segments, useLeaf } from "@naturecare/ui";
import type { AccountSettings } from "../domain/accountSettings";
import type { Preferences } from "../domain/preferences";

export const line = { flexDirection: "row-reverse", alignItems: "center" } as const;
export const UNSAVED = "تغيير لم يُحفظ";
export type Say = (text: string, more?: { icon?: string; error?: boolean; /** Said from above: the foot is busy. */ high?: boolean; action?: { label: string; onPress: () => void } }) => void;
export type Message = "wa_no_answer" | "wa_phone_off";
export type Desk = {
  /** What is kept, and what he chooses now. */
  value: Preferences; draft: Preferences; set: (patch: Partial<Preferences>) => void;
  /** The settings kept in his account; null where the server has none. */
  account: { draft: AccountSettings; set: (patch: Partial<AccountSettings>) => void; captain: string } | null;
  /** The changes that are not kept yet, by their key in prefChanges and accountSettings. */
  changed: ReadonlySet<string>;
  currency: string; say: Say;
  /** What the packing button would count now. */
  packing: (by: "kinds" | "units") => number;
  /** The app's own lock; null where the phone has none to offer. */
  lock: { on: boolean; turn: (on: boolean) => Promise<void>; now: () => void } | null;
  /** The message that stands open for writing. */
  message: Message; openMessage: (key: Message) => void;
  onPermissions: () => void;
};
const DeskContext = createContext<Desk | null>(null);
export const DeskProvider = DeskContext.Provider;
export function useDesk() {
  const desk = useContext(DeskContext);
  if (!desk) throw Error("A setting stands on its page");
  return desk;
}

/** One setting: its name, its control, and what follows from it. */
export function Block({ title, keys = [], end, note, children, testID }: { title?: string; /** The changes that light its golden leaf. */ keys?: string[]; end?: React.ReactNode; note?: string; children: React.ReactNode; testID?: string }) {
  const c = useLeaf(), { changed } = useDesk(), waits = keys.some((key) => changed.has(key));
  return (
    <View testID={testID} style={{ paddingVertical: 13 }}>
      {!!title && (
        <View style={[line, { justifyContent: "space-between", gap: 12, minHeight: 34, paddingBottom: 9 }]}>
          <View style={[line, { gap: 8, flex: 1, minWidth: 0 }]}><L accessibilityRole="header" size={17} weight={700} style={{ flexShrink: 1 }}>{title}</L>{waits && <Petal label={UNSAVED} />}</View>
          {end}
        </View>
      )}
      {children}
      {!!note && <L size={13} color={c.muted} style={{ marginTop: 8 }}>{note}</L>}
    </View>
  );
}

type Flag = { [K in keyof Preferences]: Preferences[K] extends boolean ? K : never }[keyof Preferences];
export function Toggle({ k, title, note, shown, disabled, testID }: { k: Flag; title: string; note?: string; /** What it stands at where the choice does not decide. */ shown?: boolean; disabled?: boolean; testID?: string }) {
  const { draft, set, changed } = useDesk(), on = shown ?? draft[k];
  return <Row testID={testID} title={title} note={note} dot={changed.has(k) ? UNSAVED : undefined} mark="switch" on={on} disabled={disabled} onPress={() => set({ [k]: !draft[k] } as Partial<Preferences>)} />;
}

export function Pick<K extends keyof Preferences>({ k, label, items }: { k: K; label: string; items: { key: Preferences[K] & string; label: string; name?: string; testID?: string }[] }) {
  const { draft, set } = useDesk();
  return <Segments role="radio" label={label} items={items} value={draft[k] as Preferences[K] & string} onChange={(key) => set({ [k]: key } as Partial<Preferences>)} />;
}
