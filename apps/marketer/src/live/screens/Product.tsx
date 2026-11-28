import React, { useState } from "react";
import { ScrollView, View } from "react-native";
import { useVideoPlayer, VideoView } from "expo-video";
import { Banner, Button, Card, Field, Row, Txt } from "../../design/kit";
import { space } from "../../design/tokens";
import { formatMoney } from "../../design/format";
import { digits, lineFor, type Item, type Product } from "../model";
import { Photo, Stepper, safeUrl } from "../parts";

function Film({ url }: { url: string }) {
  const player = useVideoPlayer(url);
  return <VideoView player={player} nativeControls style={{ height: 210, width: "100%", borderRadius: 14 }} />;
}

export function ProductScreen({ product: p, current, save, hideAmounts }: { product: Product; current?: Item; save: (i: Item) => void; hideAmounts: boolean }) {
  const [qty, setQty] = useState(current?.qty ?? 1);
  const [profit, setProfit] = useState(String(current?.profit ?? 0));
  const [error, setError] = useState("");
  const max = p.max_order_qty ?? 10000;
  const x = Number(digits(profit));
  const valid = Number.isFinite(x) && x >= 0;
  const hide = (n: number) => (hideAmounts ? "••••" : formatMoney(n));
  const images = p.media.flatMap((m) => (m.kind === "spin360" ? (m.frames ?? []).slice(0, 1) : m.kind === "image" ? [m.url] : [])).filter(safeUrl).slice(0, 6);
  const videos = p.media.filter((m) => m.kind === "video" && safeUrl(m.url));
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.md, gap: space.md }}>
      <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: "row-reverse", gap: space.sm }}>
        {(images.length ? images : [undefined]).map((u, i) => (
          <View key={i} style={{ width: 320 }}><Photo uri={u} label={p.name} height={260} /></View>
        ))}
      </ScrollView>
      {videos.map((m, i) => <Film key={i} url={m.url} />)}
      <Card>
        <Txt kind="title">{p.name}</Txt>
        {!!p.description && <Txt tone="soft">{p.description}</Txt>}
        <Row label="سعر القطعة (قبل ربحك)" value={formatMoney(p.price)} strong />
        <Row label="أعلى ربح للقطعة" value={formatMoney(p.max_profit)} tone="soft" />
        {p.max_order_qty != null && <Row label="الحد الأعلى للطلب" value={`${p.max_order_qty} قطعة`} tone="soft" />}
      </Card>
      <Card>
        <Txt kind="heading">الكمية</Txt>
        <View style={{ alignSelf: "flex-end" }}><Stepper label="الكمية" value={qty} min={1} max={max} onChange={setQty} /></View>
        <Field label="ربحك لكل قطعة (ل.س)" value={profit} onChangeText={(v) => { setProfit(v); setError(""); }} keyboardType="decimal-pad" ltr hint={`الحد الأعلى ${formatMoney(p.max_profit)}`} error={error} />
        {valid && (
          <View style={{ gap: space.xs }}>
            <Row label="سعر الزبون للقطعة" value={formatMoney(p.price + x)} />
            <Row label="إجمالي الزبون لهذا المنتج" value={formatMoney((p.price + x) * qty)} />
            <Row label="ربحك الكلي (تقدير)" value={hide(x * qty)} tone="success" strong />
          </View>
        )}
        <Banner tone="info" message="السعر النهائي وأجرة التوصيل يؤكدهما النظام عند مراجعة الطلب." />
        <Button title={current ? "تحديث السلة" : "أضيفي إلى السلة"} onPress={() => { try { save(lineFor(p, String(qty), profit)); } catch (e) { setError((e as Error).message); } }} />
      </Card>
    </ScrollView>
  );
}
