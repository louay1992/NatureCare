// The bar he fills himself, arranged on the bar itself: he touches a slot and says what stands in it. What is already in the bar changes places,
// and «حسابي» never leaves, because the settings and the way out are there. Then the page the app begins on, and the shape of the bar.
import React, { useState } from "react";
import { View } from "react-native";
import { Chip, L, LeafBar, LeafButton, LeafIcon, Rows, Segments, Squeeze, isBig, leaf, useLeaf, useLetters, BAR_ROOM } from "@naturecare/ui";
import { defaultTabs, parseTabs, placeTab, serializeTabs, tabCatalog, tabIds, tabPresets, type TabId } from "../domain/navigation";
import { choiceNames } from "../domain/prefChanges";
import { Block, Toggle, useDesk } from "./SettingDesk";

export function NavBar() {
  const c = useLeaf(), { draft, set, say } = useDesk(), big = isBig(useLetters()), tabs = parseTabs(draft.navTabs, draft.privateProfit), [slot, choose] = useState(1), here = tabs[slot], fixed = here === "account";
  const all = tabIds.filter((id) => id !== "profits" || draft.privateProfit), columns = big ? 2 : 3, basis = big ? "45%" : "30%";
  const keep = (next: TabId[]) => set({ navTabs: serializeTabs(next) });
  return (
    <>
      <Block title="المس خانة في الشريط لتغييرها" keys={["navTabs"]} testID="nav-editor">
        <View testID="nav-editor-preview" accessibilityLabel={"الشريط الآن: " + tabs.map((id) => tabCatalog[id].label).join("، ")} style={{ height: BAR_ROOM + 30, marginHorizontal: -12 }}>
          <LeafBar testID="nav-editor-bar" picking kind={draft.navStyle} tabs={tabs.map((id, i) => ({ key: id, label: tabCatalog[id].label, icon: tabCatalog[id].icon, testID: "nav-slot-" + i }))} active={here} onChange={(id) => choose(tabs.indexOf(id as TabId))}
            flower={{ lit: 24, testID: "nav-editor-flower", label: "من الكيس", name: "زهرة الشريط، مكانها ثابت", onPress: () => say("الزهرة ثابتة في وسط الشريط، وتفتح الكيس الذي في يدك", { icon: "info" }) }} />
        </View>
        <L weight={700} accessibilityLiveRegion="polite" style={{ marginTop: 14 }}>{`الخانة ${slot + 1}: ${tabCatalog[here].label}`}</L>
        {fixed && <L size={13} color={c.muted}>«حسابي» ثابت في الشريط. تستطيع نقله إلى خانة أخرى فقط.</L>}
        <View accessibilityRole="radiogroup" accessibilityLabel="ما يوضع في الخانة" style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
          {all.map((id) => {
            const at = tabs.indexOf(id), on = id === here, off = fixed && at < 0, swaps = at >= 0 && !on;
            return (
              <Squeeze key={id} testID={"nav-pick-" + id} accessibilityRole="radio" aria-checked={on} accessibilityState={{ checked: on, disabled: off }} accessibilityLabel={tabCatalog[id].label + (swaps ? `، في الخانة ${at + 1}، يتبادلان` : "")}
                onPress={() => { if (off) return say("«حسابي» لا يغادر الشريط. بدّله مع خانة أخرى", { icon: "info" }); if (!on) { keep(placeTab(tabs, slot, id)); } }}
                style={{ flexGrow: 1, flexBasis: basis, opacity: off ? 0.45 : 1 }}
                face={[{ minHeight: 84, paddingHorizontal: 6, paddingVertical: 10, alignItems: "center", justifyContent: "center", gap: 4, backgroundColor: on ? c.action : c.wash }, leaf("chip")]}>
                <LeafIcon name={tabCatalog[id].icon} size={24} color={on ? "#FFFFFF" : c.primary} />
                <L center size={14} weight={600} color={on ? "#FFFFFF" : c.text}>{tabCatalog[id].label}</L>
                {swaps && <L center size={12} color={c.muted}>{`خانة ${at + 1}، يتبادلان`}</L>}
              </Squeeze>
            );
          })}
          {/* The last line keeps the width of the others. */}
          {Array.from({ length: (columns - (all.length % columns)) % columns }, (_, i) => <View key={i} style={{ flexGrow: 1, flexBasis: basis }} />)}
        </View>
      </Block>
      <Block title="أو خذ ترتيباً جاهزاً">
        <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 }}>
          {tabPresets.filter((set) => draft.privateProfit || !set.tabs.includes("profits")).map((set) => (
            <Chip key={set.id} testID={"nav-preset-" + set.id} role="radio" label={set.label} name={`ترتيب ${set.label}، ${set.hint}`} on={serializeTabs(tabs) === serializeTabs(set.tabs)} onPress={() => keep(set.tabs)} />
          ))}
        </View>
        {serializeTabs(tabs) !== serializeTabs(defaultTabs) && <LeafButton testID="nav-default" kind="text" size="small" icon="undo" label="أعد الترتيب الأصلي" onPress={() => keep(defaultTabs)} style={{ marginTop: 6 }} />}
      </Block>
    </>
  );
}

export function NavHome() {
  const { draft, set } = useDesk(), tabs = parseTabs(draft.navTabs, draft.privateProfit), outside = !(tabs as readonly string[]).includes(draft.home);
  return (
    <Block title="الشاشة الأولى عند فتح التطبيق" keys={["home"]} note={outside ? `«${choiceNames.home[draft.home]}» خارج الشريط. تُفتح أولاً، وتجدها بعد ذلك في كل الأقسام.` : undefined}>
      <Segments role="radio" label="الشاشة الأولى" value={draft.home} onChange={(home) => set({ home })} items={(["home", "orders", "account"] as const).map((key) => ({ key, label: choiceNames.home[key], testID: "home-" + key }))} />
    </Block>
  );
}

export function NavShape() {
  const { draft, set } = useDesk();
  return (
    <Block title="شكل الشريط السفلي" keys={["navStyle"]}>
      <Segments role="radio" label="شكل الشريط السفلي" value={draft.navStyle} onChange={(navStyle) => set({ navStyle })} items={(["classic", "orb", "compact"] as const).map((key) => ({ key, label: choiceNames.navStyle[key], testID: "nav-" + key }))} />
      <Rows ground style={{ marginTop: 12 }}><Toggle k="navPlus" testID="nav-plus" title="البيع الخاص تحت الزهرة" note={draft.navPlus ? "يظهر حين تلمس زهرة الشريط" : "تجده في كل الأقسام"} /></Rows>
    </Block>
  );
}
