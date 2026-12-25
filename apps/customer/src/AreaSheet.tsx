// «منطقتك»: the governorate, then the area, with its delivery fee beside it. No phone and no account: it only tells her
// early what delivery will cost and what reaches her. The checkout asks for the full address and the server prices it.
import React, { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { Check, ChevronLeft, MapPin } from "lucide-react-native";
import { SkeletonBlock, SkeletonRegion } from "@naturecare/ui/src/Skeleton";
import { useUITheme } from "@naturecare/ui/src/theme";
import type { AreaApi } from "./area";
import type { PlaceArea } from "./api";
import { fold } from "./catalog";
import { money } from "./format";
import { Sheet } from "./Sheet";
import { Press, PrimaryButton, SearchField, T, rtlRow } from "./ui";

export const feeText = (a: Pick<PlaceArea, "fee" | "served">) => (!a.served ? "لا يصل إليها التوصيل الآن" : a.fee == null ? "تُحدَّد الرسوم عند تأكيد الطلب" : a.fee === 0 ? "توصيل مجاني" : `توصيل ${money(a.fee)}`);

export function AreaSheet({ open, close, area }: { open: boolean; close: () => void; area: AreaApi }) {
  const theme = useUITheme();
  const [province, setProvince] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const { places, chosen, choose } = area;
  const at = province ?? null;
  const rows = useMemo(() => {
    const q = fold(query).replace(/^ال/, "");
    if (q.length < 2) return null;
    return (places?.provinces ?? []).flatMap((p) => p.areas.filter((a) => fold(a.name).includes(q)).map((a) => ({ p, a }))).slice(0, 40);
  }, [places, query]);
  const inside = places?.provinces.find((p) => p.id === at);
  const list = rows ?? inside?.areas.map((a) => ({ p: inside, a })) ?? null;
  const row = (key: string, title: string, note: string | null, onPress: () => void, on = false, disabled = false) => (
    <Pressable key={key} onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ selected: on, disabled }} testID={`area-${key}`}
      accessibilityLabel={[title, note].filter(Boolean).join("، ")}
      style={({ pressed }) => [rtlRow, { gap: 12, minHeight: 56, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: theme.line, opacity: disabled ? 0.55 : pressed ? 0.6 : 1 }]}>
      <View style={{ flex: 1, minWidth: 0 }}><T size={16} bold={on}>{title}</T>{!!note && <T size={13} color={theme.inkSoft}>{note}</T>}</View>
      {on ? <Check size={20} color={theme.brand} strokeWidth={2.6} /> : !list ? <ChevronLeft size={20} color={theme.inkSoft} /> : null}
    </Pressable>
  );
  return (
    <Sheet open={open} close={close} tall title={inside && !rows ? inside.name : "منطقتك"} testID="area-sheet" footer={chosen ? (
      <View style={[rtlRow, { justifyContent: "space-between", gap: 12 }]}>
        <T size={14} color={theme.inkSoft} style={{ flex: 1 }}>{chosen.provinceName}، {chosen.name}</T>
        <Press onPress={() => { choose(null); setProvince(null); }} label="ألغِ تحديد المنطقة" testID="area-clear"><T size={15} bold color={theme.brand}>ألغِ التحديد</T></Press>
      </View>) : undefined}>
      {places && <SearchField value={query} onChange={setQuery} placeholder="ابحث عن منطقتك" testID="area-search" />}
      {places ? <View>
        {!!inside && !rows && <Press onPress={() => setProvince(null)} label="كل المحافظات" testID="area-back" style={{ alignSelf: "flex-end" }}><T size={14} bold color={theme.brand}>كل المحافظات</T></Press>}
        {list ? list.map(({ p, a }) => row(a.id, rows ? `${a.name}، ${p.name}` : a.name, feeText(a), () => { choose({ province: p.id, provinceName: p.name, area: a.id, name: a.name }); setQuery(""); close(); }, chosen?.area === a.id, !a.served))
          : places.provinces.map((p) => row(p.id, p.name, null, () => setProvince(p.id), chosen?.province === p.id))}
        {list?.length === 0 && <T size={15} center color={theme.inkSoft} style={{ paddingVertical: 24 }}>لا منطقة بهذا الاسم. جرّب جزءاً أقصر منه.</T>}
      </View> : area.failed ? <View style={{ gap: 12, paddingVertical: 24, alignItems: "center" }} testID="area-failed">
        <MapPin size={28} color={theme.inkSoft} /><T size={15} center>تعذّرت قراءة المناطق الآن.</T>
        <PrimaryButton label="حاول مجدداً" tone="soft" onPress={area.retry} />
      </View> : <SkeletonRegion label="جارٍ تحميل المناطق" style={{ gap: 16 }}>{[0, 1, 2, 3, 4].map((i) => <SkeletonBlock key={i} height={40} />)}</SkeletonRegion>}
    </Sheet>
  );
}
