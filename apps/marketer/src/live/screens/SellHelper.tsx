import React, { useState } from "react";
import { Platform, Pressable, Share, StyleSheet, View } from "react-native";
import { Check, Copy, Pencil, Share2, Sparkles } from "lucide-react-native";
import { Disclosure } from "@naturecare/ui/src/Disclosure";
import { Button, Chip, Txt } from "../../design/kit";
import { font } from "../../design/tokens";
import { formatMoney } from "../../design/format";
import { client } from "../api";
import type { Product } from "../model";
import { paymentTools } from "../paymentSurface";
import { Photo, coverOf } from "../parts";
import { useCollectionPalette } from "../collection/collectionPalette";
import { rtlRow } from "../storefront/controls";
import { sellable, sellingCopy, suggestedProfit } from "../storefront/needs";
import { useAvailabilityCatalogue } from "../storefront/availabilityService";

type Props = {
  product: Product;
  related: { complements: Product[]; alternatives: Product[]; cheaper?: Product };
  photo?: string;
  category?: string;
  now: number | undefined;
  disabled: boolean;
  hidden: boolean;
  amount?: number;
  apply: (amount: string) => void;
  open: (item: Product) => void;
  card: (withPrice: boolean) => void;
  studio?: (id: string, profit: string) => void;
};

export function SellHelper({ product, photo, category, related, now, disabled, hidden, amount, apply, open, studio, card }: Props) {
  const c = useCollectionPalette();
  const [lead, setLead] = useState("name");
  const [whatsapp, setWhatsApp] = useState(false);
  const [withPrice, include] = useState(true);
  const [short, shorten] = useState(false);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const labels = useAvailabilityCatalogue();
  const suggestion = suggestedProfit(product);
  const valid = !disabled && sellable(product, now, labels);
  const priced = valid && amount != null && amount >= 0 && amount <= product.max_profit;
  const price = priced && !hidden && withPrice ? "سعر القطعة " + formatMoney(product.price + amount) + " قبل التوصيل" : "";
  // Share only the approved selling copy. Even a compact draft must retain
  // required warnings. Neither the company's price nor private notes go out.
  const draft = sellingCopy({ name: product.name, warnings: product.warnings }, short ? "name" : lead, price);
  const text = short ? draft.post : whatsapp ? draft.whatsapp : draft.post;
  const faq: [string, string | null | undefined][] = [
    ["شو طريقة الاستخدام؟", product.usage],
    ["شو المكوّنات؟", product.ingredients],
    ["في تحذيرات؟", product.warnings],
  ];
  const { alternatives, complements, cheaper } = related;
  async function refine() {
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = await client.functions.invoke("catalogue-companion", { body: { mode: "sell", product: product.id } });
      if (error || !["name", "price", "availability"].includes(data?.choice)) throw Error();
      setLead(data.choice);
      shorten(false);
      setMessage("رتّبنا النصّين من بيانات المشاركة المسموحة. راجعيهما قبل الإرسال.");
    } catch {
      setLead("name");
      setMessage("التحليل غير متاح حالياً. اعتمدنا الاسم والسعر الظاهر والتحذيرات فقط.");
    } finally {
      setBusy(false);
    }
  }
  async function send(copy: boolean) {
    if (!valid || !sellable(product, Date.now(), labels)) {
      setMessage("تغيّر التوفّر أو انتهى العرض. حدّثي المنتج أولاً.");
      return;
    }
    setMessage("");
    try {
      if (copy || (Platform.OS === "web" && !navigator.share)) {
        await paymentTools.copy(text);
        setMessage("نُسخ النص.");
      } else if (Platform.OS === "web") await navigator.share({ text });
      else await Share.share({ message: text });
    } catch {
      setMessage("لم تكتمل العملية. بإمكانك تحديد النص ونسخه.");
    }
  }
  return (
    <View style={{ gap: 10 }} testID="sell-helper">
      <View style={styles.row}>
        <View style={{ width: 59 }}>
          <Photo product={!photo ? product : undefined} uri={photo || coverOf(product)} label={product.name} height={59} />
        </View>
        <View style={{ flex: 1 }}>
          {!!category && (
            <Txt kind="caption" tone="soft">
              {category}
            </Txt>
          )}
          <Txt kind="heading" style={styles.bold}>
            {product.name}
          </Txt>
        </View>
      </View>
      {!valid ? (
        <Txt tone="warning">تحقّقي من التوفّر والسعر قبل مشاركة المنتج.</Txt>
      ) : (
        <>
          <View style={[styles.row, styles.segment, { backgroundColor: c.brandSoft }]}>
            {["منشور للترويج", "رسالة واتساب"].map((title, i) => (
              <Pressable
                key={title}
                accessibilityRole="tab"
                accessibilityState={{ selected: whatsapp === !!i }}
                onPress={() => {
                  setWhatsApp(!!i);
                  setMessage("");
                }}
                style={({ pressed }) => [styles.tab, whatsapp === !!i && { backgroundColor: c.surface }, pressed && styles.dim]}
              >
                <Txt kind="small" style={[styles.bold, { textAlign: "center", color: whatsapp === !!i ? c.brand : c.inkSoft }]}>
                  {title}
                </Txt>
              </Pressable>
            ))}
          </View>
          <Txt kind="caption" tone="soft">
            ابدئي النصّين بـ
          </Txt>
          <View style={[styles.row, { flexWrap: "wrap", gap: 5 }]}>
            {[
              ["name", "تعريف بالمنتج"],
              ["price", "سعر القطعة"],
              ["availability", "التوفّر"],
            ].map(([key, title]) => (
              <Chip
                key={key}
                title={title}
                active={lead === key && !short}
                disabled={busy || (key === "price" && !price)}
                onPress={() => {
                  setLead(key);
                  shorten(false);
                  setMessage("");
                }}
              />
            ))}
          </View>
          <View style={[styles.preview, { backgroundColor: c.surfaceAlt, borderColor: c.line }]}>
            <Txt kind="caption" tone="soft">
              النص اللي رح تشوفه الزبونة
            </Txt>
            <Txt testID="selling-text" selectable accessibilityLiveRegion="polite">
              {text}
            </Txt>
          </View>
          <View style={[styles.row, { justifyContent: "space-between", flexWrap: "wrap" }]}>
            <Button
              small
              variant="ghost"
              icon={Sparkles}
              title={busy ? "نرتّب النصّين…" : "رتّبي النصّين"}
              disabled={busy}
              onPress={() => void refine()}
            />
            <Button
              small
              variant="ghost"
              title={short ? "النص الكامل" : "اختصار النص"}
              onPress={() => {
                shorten(!short);
                setMessage("");
              }}
            />
          </View>
          {!!message && (
            <Txt kind="small" tone="brand" accessibilityLiveRegion="polite">
              {message}
            </Txt>
          )}
          {!hidden && priced ? (
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: withPrice }}
              onPress={() => {
                include(!withPrice);
                if (withPrice && lead === "price") setLead("name");
                setMessage("");
              }}
              style={({ pressed }) => [styles.row, { minHeight: 40 }, pressed && styles.dim]}
            >
              <View style={[styles.check, { backgroundColor: withPrice ? c.brand : c.surface, borderColor: c.brand }]}>
                {withPrice && <Check size={14} color={c.onBrand} />}
              </View>
              <Txt kind="small">مع سعر الزبونة</Txt>
            </Pressable>
          ) : (
            <Txt kind="small" tone="soft">
              {hidden ? "المبالغ مخفيّة" : "اختاري ربحاً صالحاً لإظهار السعر."}
            </Txt>
          )}
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Button small title="نسخ النص" icon={Copy} onPress={() => void send(true)} />
            </View>
            <View style={{ flex: 1 }}>
              <Button small title="مشاركة النص" icon={Share2} variant="secondary" onPress={() => void send(false)} />
            </View>
          </View>
          {!hidden && (
            <>
              <Button title="بطاقة مشاركة المنتج" variant="secondary" icon={Pencil} testID="selling-card" onPress={() => card(priced && withPrice)} />
              {studio && priced && <Button title="صمّمي إعلاناً" variant="ghost" onPress={() => studio(product.id, String(amount))} />}
            </>
          )}
        </>
      )}
      <Txt kind="heading">أسئلة الزبونة</Txt>
      {faq.map(([title, value]) => (
        <Disclosure key={title} title={title} open={answer === title} onToggle={() => setAnswer(answer === title ? "" : title)}>
          <Txt>{value?.trim() || "غير مذكور في الكتالوج. اسألي الإدارة قبل الإجابة."}</Txt>
        </Disclosure>
      ))}
      {valid && !hidden && (
        <Disclosure
          title="تسعير مقترح للقطعة"
          open={answer === "suggest"}
          onToggle={() => setAnswer(answer === "suggest" ? "" : "suggest")}
        >
          <Txt>
            {product.open_profit ? "اقتراح 10٪" : "نصف السقف"} · ربحك {formatMoney(suggestion)} وسعر الزبون{" "}
            {formatMoney(product.price + suggestion)}
          </Txt>
          <Button variant="secondary" title="استخدام الربح المقترح" onPress={() => apply(String(suggestion))} />
        </Disclosure>
      )}
      {!hidden && cheaper && (
        <>
          <Txt kind="heading">بديل أرخص لهذا المنتج</Txt>
          <Button
            variant="secondary"
            title={"بديل معتمد · " + cheaper.name + " · " + formatMoney(cheaper.price)}
            onPress={() => open(cheaper)}
          />
        </>
      )}
      {alternatives
        .filter((p) => hidden || p !== cheaper)
        .slice(0, 3)
        .map((p) => (
          <Button variant="ghost" key={"a" + p.id} title={"بديل · " + p.name} onPress={() => open(p)} />
        ))}
      {complements.slice(0, 3).map((p) => (
        <Button variant="ghost" key={"c" + p.id} title={"منتج مكمّل · " + p.name} onPress={() => open(p)} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { ...rtlRow, gap: 9 },
  bold: { fontFamily: font.bold },
  dim: { opacity: 0.64 },
  segment: { borderRadius: 16, padding: 4, gap: 4 },
  tab: { flex: 1, minHeight: 44, borderRadius: 13, justifyContent: "center" },
  preview: { gap: 6, borderRadius: 16, borderWidth: 1, padding: 14 },
  check: { width: 20, height: 20, borderRadius: 6, borderWidth: 1, alignItems: "center", justifyContent: "center" },
});
