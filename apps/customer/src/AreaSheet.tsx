// «منطقتك»: the governorate, then the area, with its delivery fee beside it. No phone and no account: it only tells her
// early what delivery will cost and what reaches her. The checkout asks for the full address and the server prices it.
// Her first area is taken at once. Another in its place, or none, moves the fee in her cart: the «N تغييرات» bar shows both
// with their fees and waits for her yes (owner, 25 December 2026).
import React, { useCallback, useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { Check, ChevronLeft, MapPin } from "lucide-react-native";
import { SkeletonBlock, SkeletonRegion } from "@naturecare/ui/src/Skeleton";
import { ChangesBar } from "@naturecare/ui/src/ChangesBar";
import { useUITheme } from "@naturecare/ui/src/theme";
import type { AreaApi, ChosenArea } from "./area";
import type { PlaceArea } from "./api";
import { fold } from "./catalog";
import { money } from "./format";
import { Sheet } from "./Sheet";
import { Press, PrimaryButton, SearchField, T, isOn, rtlRow } from "./ui";

export const feeText = (a: Pick<PlaceArea, "fee" | "served">) => (!a.served ? "لا يصل إليها التوصيل الآن" : a.fee == null ? "تُحدَّد الرسوم عند تأكيد الطلب" : a.fee === 0 ? "توصيل مجاني" : `توصيل تقديري ${money(a.fee)}`);

/** An area as the bar tells it: its name, and what delivery to it costs when the server says so. */
export function areaWords(chosen: ChosenArea | null, places: AreaApi["places"]) {
  if (!chosen) return "بلا منطقة";
  const now = places?.provinces.find((p) => p.id === chosen.province)?.areas.find((a) => a.id === chosen.area);
  return `${chosen.name}، ${chosen.provinceName}${now ? ` (${feeText(now)})` : ""}`;
}

export function AreaSheet({ open, close, area }: { open: boolean; close: () => void; area: AreaApi }) {
  const theme = useUITheme();
  const [province, setProvince] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const { places, chosen, choose } = area;
  // What she picked in place of her area, waiting for her yes. `undefined`: nothing.
  const [draft, setDraft] = useState<ChosenArea | null | undefined>(undefined);
  const drop = useCallback(() => setDraft(undefined), []);
  const leave = useCallback(() => { drop(); close(); }, [drop, close]);
  const picked = draft === undefined ? chosen : draft, count = draft === undefined ? 0 : 1;
  const pick = (next: ChosenArea) => {
    if (!chosen) { choose(next); setQuery(""); close(); return; }
    setDraft(chosen.area === next.area && chosen.province === next.province ? undefined : next);
  };
  const apply = () => {
    if (draft === undefined) return;
    if (draft && (area.failed || !places)) { area.retry(); return; }
    if (draft) {
      const current = places?.provinces.find(p => p.id === draft.province);
      const zone = current?.areas.find(a => a.id === draft.area);
      if (!current || !zone?.served) { drop(); return; }
      choose({ ...draft, provinceName: current.name, name: zone.name });
    } else { choose(null); setProvince(null); }
    setQuery(""); leave();
  };
  const nextZone = draft && places?.provinces.find(p=>p.id===draft.province)?.areas.find(a=>a.id===draft.area);
  const delta = !area.failed && nextZone?.served && nextZone.fee != null && area.now?.served && area.now.fee != null
    ? nextZone.fee - area.now.fee : null;
  const changeText = delta === null ? "" : delta === 0 ? " · الأجرة نفسها" :
    " · " + (delta > 0 ? "زيادة " : "توفير ") + money(Math.abs(delta));
  const at = province ?? null;
  const rows = useMemo(() => {
    const q = fold(query).replace(/^ال/, "");
    if (q.length < 2) return null;
    return (places?.provinces ?? []).flatMap((p) => p.areas.filter((a) => fold(a.name).includes(q)).map((a) => ({ p, a }))).slice(0, 40);
  }, [places, query]);
  const inside = places?.provinces.find((p) => p.id === at);
  const list = rows ?? inside?.areas.map((a) => ({ p: inside, a })) ?? null;
  const row = (key: string, title: string, note: string | null, onPress: () => void, on = false, disabled = false) => (
    <Pressable key={key} onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ selected: on, disabled }} {...isOn(on)} testID={`area-${key}`}
      accessibilityLabel={[title, note].filter(Boolean).join("، ")}
      style={({ pressed }) => [rtlRow, { gap: 12, minHeight: 56, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: theme.line, opacity: disabled ? 0.55 : pressed ? 0.6 : 1 }]}>
      <View style={{ flex: 1, minWidth: 0 }}><T size={16} bold={on}>{title}</T>{!!note && <T size={13} color={theme.inkSoft}>{note}</T>}</View>
      {on ? <Check size={20} color={theme.brand} strokeWidth={2.6} /> : !list ? <ChevronLeft size={20} color={theme.inkSoft} /> : null}
    </Pressable>
  );
  return (
    <Sheet open={open} close={leave} tall title={inside && !rows ? inside.name : "منطقتك"} testID="area-sheet" footer={chosen ? (
      <ChangesBar count={count} numerals="arabic" onDiscard={drop} onUndo={drop}
        changes={count ? [{ key: "area", label: "منطقتك", before: areaWords(chosen, places), after: areaWords(draft ?? null, places) + changeText }] : undefined}
        action={{ label: draft === null ? "ألغِ التحديد" : "اعتمد المنطقة", onPress: apply, testID: "area-apply" }}
        idle={<View style={[rtlRow, { justifyContent: "space-between", gap: 12 }]}>
        <T size={14} color={theme.inkSoft} style={{ flex: 1 }}>{chosen.provinceName}، {chosen.name}</T>
        <Press onPress={() => setDraft(null)} label="ألغِ تحديد المنطقة" testID="area-clear"><T size={15} bold color={theme.brand}>ألغِ التحديد</T></Press>
      </View>} />) : undefined}>
      {places && area.failed && <PrimaryButton label="تعذّر تحديث التغطية. أعد المحاولة" tone="soft" onPress={area.retry} />}
      {places && <SearchField value={query} onChange={setQuery} placeholder="ابحث عن منطقتك" testID="area-search" />}
      {places ? <View>
        {!!inside && !rows && <Press onPress={() => setProvince(null)} label="كل المحافظات" testID="area-back" style={{ alignSelf: "flex-end" }}><T size={14} bold color={theme.brand}>كل المحافظات</T></Press>}
        {list ? list.map(({ p, a }) => row(a.id, rows ? `${a.name}، ${p.name}` : a.name, area.failed ? null : feeText(a), () => pick({ province: p.id, provinceName: p.name, area: a.id, name: a.name }), picked?.area === a.id, area.failed || !a.served))
          : places.provinces.map((p) => row(p.id, p.name, null, () => setProvince(p.id), picked?.province === p.id))}
        {list?.length === 0 && <T size={15} center color={theme.inkSoft} style={{ paddingVertical: 24 }}>لا منطقة بهذا الاسم. جرّب جزءاً أقصر منه.</T>}
      </View> : area.failed ? <View style={{ gap: 12, paddingVertical: 24, alignItems: "center" }} testID="area-failed">
        <MapPin size={28} color={theme.inkSoft} /><T size={15} center>تعذّرت قراءة المناطق الآن.</T>
        <PrimaryButton label="حاول مجدداً" tone="soft" onPress={area.retry} />
      </View> : <SkeletonRegion label="جارٍ تحميل المناطق" style={{ gap: 16 }}>{[0, 1, 2, 3, 4].map((i) => <SkeletonBlock key={i} height={40} />)}</SkeletonRegion>}
    </Sheet>
  );
}
