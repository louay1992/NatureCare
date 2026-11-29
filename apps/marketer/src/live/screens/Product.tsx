import React, { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useVideoPlayer, VideoView } from "expo-video";
import { Banner, Button, Card, Field, Row, Txt } from "../../design/kit";
import { space } from "../../design/tokens";
import { formatMoney } from "../../design/format";
import { digits, lineFor, type Item, type Product } from "../model";
import { Photo, Stepper, safeUrl, thumbOf } from "../parts";

function Film({ url }: { url: string }) {
  const player = useVideoPlayer(url);
  return <VideoView player={player} nativeControls style={{ height: 210, width: "100%", borderRadius: 14 }} />;
}

function Related({ title, items, open }: { title: string; items: Product[]; open?: (p: Product) => void }) {
  if (!items.length || !open) return null;
  return (
    <Card>
      <Txt kind="heading">{title}</Txt>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: "row-reverse", gap: space.sm }}>
        {items.map((r) => (
          <Pressable key={r.id} accessibilityRole="button" accessibilityLabel={`${r.name}، ${formatMoney(r.price)}`} onPress={() => open(r)} style={{ width: 132, gap: 4 }}>
            <Photo uri={thumbOf(r)} label={r.name} height={96} />
            <Txt kind="small" numberOfLines={2}>{r.name}</Txt>
            <Txt kind="caption" tone="brand">{formatMoney(r.price)}</Txt>
          </Pressable>
        ))}
      </ScrollView>
    </Card>
  );
}

export function ProductScreen({ product: p, current, save, hideAmounts, related, open }: { product: Product; current?: Item; save: (i: Item) => void; hideAmounts: boolean; related?: { complements: Product[]; alternatives: Product[] }; open?: (p: Product) => void }) {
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
        {!!p.summary && <Txt tone="soft">{p.summary}</Txt>}
        {!!p.tags?.length && <Txt kind="caption" tone="faint">{p.tags.join(" · ")}</Txt>}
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
      {/* Selling comes first; the product's details and the administration's related products follow. */}
      {[["التفاصيل", p.description], ["طريقة الاستخدام", p.usage], ["المكونات", p.ingredients]].filter(([, t]) => !!t).map(([title, t]) => (
        <Card key={title}><Txt kind="heading">{title}</Txt><Txt tone="soft">{t}</Txt></Card>
      ))}
      {!!p.warnings && <Banner tone="warning" message={p.warnings} />}
      <Related title="منتجات مكملة" items={related?.complements ?? []} open={open} />
      <Related title="بدائل" items={related?.alternatives ?? []} open={open} />
    </ScrollView>
  );
}
