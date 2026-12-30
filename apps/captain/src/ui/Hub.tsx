// «كل الأقسام»: every section always in the same place, and what waits for him written inside its own cell, never in a strip of its own. A gold
// petal only where something waits on him. One search answers for the sections and for the settings together.
import React from "react";
import { View, useWindowDimensions } from "react-native";
import { L, LeafButton, LeafIcon, Lit, PageScroll, PageTool, PaperPage, Row, Rows, SearchField, Section, leaf, useLeaf, useLetters, type PageRefresh } from "@naturecare/ui";
import { findCells, type HubCell, type HubGroup } from "../domain/hub";
import { findSettings, sections, type Can, type Setting, type SettingWay } from "../domain/settings";
import { Empty } from "./primitives";

export function Hub({ groups, query, onQuery, onOpen, onSettings, onSetting, onWay, can, bar, onBar, fresh, onFresh, lock, refresh }: {
  groups: HubGroup[]; query: string; onQuery: (text: string) => void;
  onOpen: (id: string) => void; onSettings: () => void; onSetting: (setting: Setting) => void; onWay: (way: SettingWay["id"]) => void; can: Can;
  /** What stands in his bar now. */ bar: string; onBar: () => void;
  /** Since when what he sees is what the administration wrote; the words for now. */ fresh: { busy: boolean; note: string }; onFresh: () => void;
  /** Shuts the app at once; only where a fingerprint opens it. */ lock?: () => void;
  refresh?: PageRefresh;
}) {
  const seeking = !!query.trim(), cells = findCells(groups, query), found = findSettings(query, can);
  // What is a section of its own is not said twice.
  const ways = found.ways.filter((w) => !cells.some((c) => c.id === w.id || (w.id === "shipping" && c.id === "shipping-settings")));
  return (
    <PaperPage title="كل الأقسام" titleTestID="page-title" testID="hub-screen" refresh={refresh} tools={<PageTool icon="gear" label="الإعدادات" onPress={onSettings} />}
      fixed={<SearchField quiet testID="section-query" label="ابحث عن قسم أو إعداد" value={query} onChange={onQuery} />}>
      <PageScroll>
        {!seeking && groups.map((group, i) => (
          <View key={group.title} style={{ marginTop: i ? 24 : 4 }}>
            <L accessibilityRole="header" size={20} weight={800} style={{ marginBottom: 4 }}>{group.title}</L>
            <Cells cells={group.cells} onOpen={onOpen} />
          </View>
        ))}
        {!seeking && (
          <Rows style={{ marginTop: 20 }}>
            <Row testID="hub-customize-bar" icon="edit" title="غيّر خانات الشريط السفلي" note={"فيه الآن " + bar} onPress={onBar} />
            <Row testID="hub-refresh" icon="refresh" title="حدّث بياناتي الآن" note={fresh.note} disabled={fresh.busy} onPress={onFresh} />
            {lock && <Row testID="hub-lock" icon="lock" title="اقفل التطبيق الآن" note="يُفتح ببصمتك" onPress={lock} />}
          </Rows>
        )}
        {seeking && cells.length > 0 && <>
          <Section title="أقسام" first />
          <Rows>{cells.map((c) => <Row key={c.id} testID={idOf(c.id)} icon={c.icon} tone={c.hot ? "warn" : undefined} title={c.name} note={c.note || c.hint} disabled={!!c.why} hint={c.why} onPress={() => onOpen(c.id)} />)}</Rows>
        </>}
        {seeking && (found.blocks.length > 0 || ways.length > 0) && <>
          <Section title="إعدادات" first={!cells.length} tight={cells.length > 0} />
          <Rows>
            {found.blocks.map((s) => <Row key={s.id} icon={sections[s.section].icon} title={s.title} note={sections[s.section].title} onPress={() => onSetting(s)} />)}
            {ways.map((w) => <Row key={w.id} icon={w.icon} title={w.title} onPress={() => onWay(w.id)} />)}
          </Rows>
        </>}
        {seeking && !cells.length && !found.blocks.length && !ways.length && (
          <Empty icon="search" title="لا قسم بهذا الاسم" detail="جرّب كلمة أقصر، مثل: قبض، جرد، خط، بصمة."><LeafButton kind="second" size="small" label="اعرض كل الأقسام" onPress={() => onQuery("")} /></Empty>
        )}
      </PageScroll>
    </PaperPage>
  );
}

/** The names the journeys know two of them by. */
const known: Record<string, string> = { settings: "hub-preferences", profile: "store-card" };
const idOf = (id: string) => known[id] ?? "hub-" + id;

/** Two beside each other, more on a wide screen; one under the other where the letters are too large for two. */
function Cells({ cells, onOpen }: { cells: HubCell[]; onOpen: (id: string) => void }) {
  const c = useLeaf(), letters = useLetters(), { width } = useWindowDimensions(), narrow = width <= 345;
  const room = Math.min(width, 760) - (narrow ? 28 : 36), per = Math.max(1, Math.min(4, Math.floor((room + 12) / (138 * Math.max(1, letters * 0.86) + 12))));
  return (
    <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", marginHorizontal: -6 }}>
      {cells.map((cell) => (
        <View key={cell.id} style={{ width: `${100 / per}%`, paddingHorizontal: 6, paddingVertical: 1 }}>
          <Lit testID={idOf(cell.id)} accessibilityRole="button" accessibilityLabel={[cell.name, cell.note].filter(Boolean).join("، ")} accessibilityHint={cell.why ?? cell.hint} accessibilityState={{ disabled: !!cell.why }} disabled={!!cell.why} past={5} onPress={() => onOpen(cell.id)}
            style={{ flexDirection: "row-reverse", alignItems: "center", gap: narrow ? 9 : 12, minHeight: 66, paddingVertical: 7 }}>
            <View>
              <View style={[{ width: narrow ? 44 : 50, height: narrow ? 40 : 44, alignItems: "center", justifyContent: "center", backgroundColor: cell.why ? c.wash : c.tint }, leaf("key")]}><LeafIcon name={cell.icon} size={narrow ? 22 : 24} color={cell.why ? c.muted : c.primary} /></View>
              {cell.hot && <View style={{ position: "absolute", top: -6, right: -6, width: 20, height: 19, borderRadius: 10, borderBottomLeftRadius: 4, borderWidth: 2.5, borderColor: c.bg, backgroundColor: c.accent }} />}
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <L size={narrow ? 14 : 16} weight={600} color={cell.why ? c.muted : undefined} style={{ lineHeight: undefined }}>{cell.name}</L>
              {!!cell.note && <L size={13} weight={cell.hot ? 600 : 400} color={cell.hot ? c.warn : c.muted} style={{ lineHeight: undefined, marginTop: 2 }}>{cell.note}</L>}
            </View>
          </Lit>
        </View>
      ))}
    </View>
  );
}
