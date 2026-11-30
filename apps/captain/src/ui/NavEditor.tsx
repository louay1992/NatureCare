// The captain arranges his own bottom bar (3.3.0): ready sets, a picker for each slot, moves, and the «+» on or off.
// Nothing changes in the app until «اعتماد»; «تجاهل» drops the draft and «الافتراضي» brings back the delivery set.
import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { Button, FlexSwitch, Icon, Text, useTheme } from "./primitives";
import {
  barTabs,
  defaultTabs,
  moveTab,
  parseTabs,
  placeTab,
  serializeTabs,
  tabCatalog,
  tabIds,
  tabPresets,
  type TabId,
} from "../domain/navigation";

export function NavEditor({
  navTabs,
  navPlus,
  privateProfit,
  onApply,
}: {
  navTabs: string;
  navPlus: boolean;
  privateProfit: boolean;
  onApply: (next: { navTabs: string; navPlus: boolean }) => void;
}) {
  const { colors, s } = useTheme();
  const saved = parseTabs(navTabs, privateProfit);
  const [tabs, setTabs] = useState<TabId[]>(saved);
  const [plus, setPlus] = useState(navPlus);
  const [picking, setPicking] = useState<number | null>(null);
  // A change saved elsewhere (reset, private profit turned off) replaces an untouched draft.
  const [base, setBase] = useState(navTabs + navPlus + privateProfit);
  if (base !== navTabs + navPlus + privateProfit) {
    setBase(navTabs + navPlus + privateProfit);
    setTabs(saved);
    setPlus(navPlus);
  }
  const dirty = serializeTabs(tabs) !== serializeTabs(saved) || plus !== navPlus;
  const isDefault = serializeTabs(tabs) === serializeTabs(defaultTabs) && plus;
  const available = tabIds.filter((id) => id !== "profits" || privateProfit);
  const row = barTabs(tabs, plus);
  return (
    <View style={{ gap: 14 }} testID="nav-editor">
      {/* Live bar: what the captain will see at the bottom, in reading order. */}
      <View testID="nav-editor-preview" accessible accessibilityLabel={"معاينة القائمة: " + row.map((t) => t[1]).join("، ")} style={[s.row, { justifyContent: "space-around", backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 18, paddingVertical: 8 }]}>
        {row.map(([id, label, icon]) =>
          id === "sale" ? (
            <View key={id} style={{ alignItems: "center", gap: 2 }}>
              <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: colors.action, alignItems: "center", justifyContent: "center" }}>
                <Icon name="plus" size={16} color="#fff" />
              </View>
              <Text style={{ fontSize: 10, color: colors.muted }}>{label}</Text>
            </View>
          ) : (
            <View key={id} style={{ alignItems: "center", gap: 2, minWidth: 48 }}>
              <Icon name={icon} size={20} color={colors.primary} />
              <Text style={{ fontSize: 11, fontWeight: "700", color: colors.text }}>{label}</Text>
            </View>
          ),
        )}
      </View>

      <View style={{ gap: 6 }}>
        <Text style={{ fontWeight: "700" }}>مجموعات جاهزة</Text>
        <View style={[s.row, { flexWrap: "wrap", gap: 8 }]}>
          {tabPresets
            .filter((p) => privateProfit || !p.tabs.includes("profits"))
            .map((p) => {
              const on = serializeTabs(tabs) === serializeTabs(p.tabs);
              return (
                <Pressable
                  key={p.id}
                  testID={"nav-preset-" + p.id}
                  accessibilityRole="radio"
                  accessibilityLabel={"مجموعة " + p.label + "، " + p.hint}
                  accessibilityState={{ checked: on }}
                  onPress={() => {
                    setTabs(p.tabs);
                    setPicking(null);
                  }}
                  style={[s.chip, { borderWidth: on ? 2 : 1, borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.soft : colors.card }]}
                >
                  {on && <Icon name="check" size={16} />}
                  <Text style={{ fontSize: 14, fontWeight: on ? "700" : "400" }}>{p.label}</Text>
                </Pressable>
              );
            })}
        </View>
      </View>

      <View style={{ gap: 8 }}>
        <Text style={{ fontWeight: "700" }}>الخانات بالترتيب</Text>
        {tabs.map((id, i) => (
          <View key={id + i} style={{ gap: 8 }}>
            <View style={[s.row, { minHeight: 56, borderWidth: 1, borderColor: picking === i ? colors.primary : colors.border, borderRadius: 16, paddingHorizontal: 10, gap: 8, backgroundColor: colors.card }]}>
              <Text style={[s.muted, { width: 18, textAlign: "center", fontVariant: ["tabular-nums"] }]}>{i + 1}</Text>
              <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: colors.soft, alignItems: "center", justifyContent: "center" }}>
                <Icon name={tabCatalog[id].icon} size={18} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ fontWeight: "700" }}>{tabCatalog[id].label}</Text>
                <Text numberOfLines={1} style={[s.muted, { fontSize: 12 }]}>
                  {id === "account" ? "ثابت: فيه الإعدادات والخروج" : tabCatalog[id].hint}
                </Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={"تقديم " + tabCatalog[id].label} disabled={i === 0} onPress={() => setTabs(moveTab(tabs, i, -1))} style={[s.iconButton, { width: 40, height: 40, opacity: i === 0 ? 0.35 : 1 }]}>
                <View style={{ transform: [{ rotate: "180deg" }] }}>
                  <Icon name="chev" size={16} />
                </View>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={"تأخير " + tabCatalog[id].label} disabled={i === tabs.length - 1} onPress={() => setTabs(moveTab(tabs, i, 1))} style={[s.iconButton, { width: 40, height: 40, opacity: i === tabs.length - 1 ? 0.35 : 1 }]}>
                <Icon name="chev" size={16} />
              </Pressable>
              {id !== "account" && (
                <Pressable accessibilityRole="button" accessibilityLabel={"تغيير " + tabCatalog[id].label} accessibilityState={{ expanded: picking === i }} onPress={() => setPicking(picking === i ? null : i)} testID={"nav-slot-" + i} style={[s.iconButton, { width: 40, height: 40 }]}>
                  <Icon name="swap" size={16} />
                </Pressable>
              )}
            </View>
            {picking === i && (
              <View accessibilityRole="radiogroup" style={[s.row, { flexWrap: "wrap", gap: 8, paddingHorizontal: 4 }]}>
                {available
                  .filter((x) => x !== "account")
                  .map((x) => {
                    const here = tabs[i] === x,
                      elsewhere = !here && tabs.includes(x);
                    return (
                      <Pressable
                        key={x}
                        testID={"nav-pick-" + x}
                        accessibilityRole="radio"
                        accessibilityLabel={tabCatalog[x].label + (elsewhere ? "، يتبادل مكانه" : "")}
                        accessibilityState={{ checked: here }}
                        onPress={() => {
                          setTabs(placeTab(tabs, i, x));
                          setPicking(null);
                        }}
                        style={[s.chip, { borderWidth: here ? 2 : 1, borderColor: here ? colors.primary : colors.border, backgroundColor: here ? colors.soft : colors.card }]}
                      >
                        <Icon name={tabCatalog[x].icon} size={15} />
                        <Text style={{ fontSize: 14, fontWeight: here ? "700" : "400" }}>{tabCatalog[x].label}</Text>
                        {elsewhere && <Icon name="swap" size={13} color={colors.muted} />}
                      </Pressable>
                    );
                  })}
              </View>
            )}
          </View>
        ))}
        <Text style={[s.muted, { fontSize: 13 }]}>اختيار تبويب موجود في خانة أخرى يبادل الخانتين، فلا يتكرر.</Text>
      </View>

      <View style={[s.row, { justifyContent: "space-between", minHeight: 48 }]}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: "700" }}>زر «+» للبيع الخاص في المنتصف</Text>
          {!plus && <Text style={[s.muted, { fontSize: 13 }]}>يبقى البيع الخاص من «حسابي».</Text>}
        </View>
        <FlexSwitch testID="nav-plus" label="زر + للبيع الخاص" value={plus} onChange={setPlus} />
      </View>

      <View style={[s.row, { gap: 8 }]}>
        <Button style={{ flex: 1 }} label="اعتماد" icon="check" disabled={!dirty} testID="nav-apply" onPress={() => onApply({ navTabs: serializeTabs(tabs), navPlus: plus })} />
        <Button
          style={{ flex: 1 }}
          outline
          label="تجاهل"
          icon="x"
          disabled={!dirty}
          testID="nav-discard"
          onPress={() => {
            setTabs(saved);
            setPlus(navPlus);
            setPicking(null);
          }}
        />
      </View>
      <Button
        outline
        label="الافتراضي"
        icon="undo"
        disabled={isDefault}
        testID="nav-default"
        onPress={() => {
          setTabs(defaultTabs);
          setPlus(true);
          setPicking(null);
        }}
      />
    </View>
  );
}
