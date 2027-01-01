import { ViewportImage as Image } from "@naturecare/ui/src/ImageWindow";
import React, { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { Check, ChevronLeft, Copy, Minus, Plus, Trash2, type LucideIcon } from "lucide-react-native";
import { Button, Card, Field, Row, Txt } from "../../design/kit";
import { formatMoney } from "../../design/format";
import { usePalette } from "../../design/Theme";
import {
  allowedMethods,
  isShipping,
  methodLabel,
  shippingLine,
  type CheckoutChoice,
  type CheckoutOptions,
} from "../storefront/checkoutOptions";
import type { Place, Product, Quote } from "../model";
import { allowed, previewPhoto } from "../imageCache/engine";
import { server } from "../api";
import { candidates, normalize, type Need } from "./message";
import { available, giftNames, publicSummary } from "./review";
import type { Calculation } from "./saleService";

export function Pick({
  title,
  selected,
  onPress,
  sub,
  image,
  icon: Glyph,
  disabled = false,
}: {
  icon?: LucideIcon;
  title: string;
  selected?: boolean;
  onPress: () => void;
  sub?: string;
  image?: string;
  disabled?: boolean;
}) {
  const c = usePalette();
  const Icon = selected ? Check : ChevronLeft;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={[title, sub].filter(Boolean).join("، ")}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      style={({ pressed }) => ({
        minHeight: 50,
        flexDirection: "row-reverse",
        alignItems: "center",
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 16,
        gap: 12,
        borderWidth: 1,
        borderColor: selected ? c.brand : c.line,
        backgroundColor: selected || pressed ? c.brandSoft : c.surface,
        opacity: disabled ? 0.65 : 1,
      })}
    >
      {Glyph && (
        <View style={{ padding: 11, borderRadius: 18, backgroundColor: c.brandSoft }}>
          <Glyph color={c.brand} size={22} />
        </View>
      )}
      {image && (
        <Image source={{ uri: image }} style={{ width: 50, height: 50, borderRadius: 12 }} resizeMode="contain" />
      )}
      <View style={{ flex: 1 }}>
        <Txt tone={selected ? "brand" : "ink"}>{title}</Txt>
        {!!sub && (
          <Txt kind="small" tone="soft">
            {sub}
          </Txt>
        )}
      </View>
      <Icon color={c.brand} size={19} />
    </Pressable>
  );
}
function thumb(p: Product) {
  const media = p.media.find((m) => m.kind === "image" && allowed(server.url, m.url));
  return media ? previewPhoto(server.url, media.url, media.thumb || undefined) : undefined;
}
export function Line({
  line,
  products,
  index,
  edit,
  remove,
}: {
  line: Need;
  products: Product[];
  index: Map<string, Product>;
  edit: (l: Need) => void;
  remove: () => void;
}) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const item = line.id ? index.get(line.id) : null;
  const list = useMemo(
    () => (item ? [] : candidates(products, line, query, 8 * (page + 1) + 1)),
    [item, products, line, query, page],
  );
  const term = [line.term, ...line.hints].filter(Boolean).join(" ");
  return (
    <Card style={{ gap: 10 }}>
      {!item ? (
        <>
          <Txt tone="brand">{term ? "أي عبوة قصدك؟ " + term : "اختاري المنتج والعبوة"}</Txt>
          <Field
            label="بحث بالمنتجات"
            hideLabel
            placeholder="اسم أو لون أو قياس"
            value={query}
            onChangeText={(v) => {
              setQuery(v);
              setPage(0);
            }}
            maxLength={70}
          />
          {list.slice(page * 8, page * 8 + 8).map((p) => (
            <Pick
              key={p.id}
              image={thumb(p)}
              title={p.name}
              disabled={!available(p)}
              sub={available(p) ? p.family?.option_name : "غير متاح"}
              onPress={() => edit({ ...line, term: normalize(p.name).split(" ")[0].replace(/^ال/, ""), id: p.id })}
            />
          ))}
          {!list.length && (
            <Txt kind="small" tone="soft">
              ما لقيت تطابق. جرّبي كلمة تانية أو اختاري من المعرض.
            </Txt>
          )}
          {page > 0 && <Button title="السابق" variant="ghost" onPress={() => setPage(page - 1)} />}
          {list.length > (page + 1) * 8 && (
            <Button title="خيارات تانية" variant="ghost" onPress={() => setPage(page + 1)} />
          )}
        </>
      ) : (
        <Pick
          title={item.name}
          selected
          image={thumb(item)}
          sub="اضغطي لتغيير العبوة"
          onPress={() => edit({ ...line, id: undefined })}
        />
      )}
      <View
        style={{
          flexDirection: "row-reverse",
          alignItems: "center",
          flexWrap: "wrap",
          justifyContent: "space-between",
          gap: 6,
        }}
      >
        <Button
          icon={Minus}
          title="أقل"
          disabled={line.qty <= 1}
          variant="secondary"
          onPress={() => edit({ ...line, qty: line.qty - 1 })}
        />
        <Txt kind="heading" numeric>
          {line.qty}
        </Txt>
        <Button
          icon={Plus}
          title="أكثر"
          disabled={line.qty >= 10000}
          variant="secondary"
          onPress={() => edit({ ...line, qty: line.qty + 1 })}
        />
        <Button icon={Trash2} title="حذف" variant="ghost" onPress={remove} />
      </View>
      {line.unit && (
        <>
          <Txt>العدد للقطع ولا للعبوات؟ حددي عدد العبوات المفردة اللي اخترتيها.</Txt>
          <Button
            title={"أكّدي " + line.qty + " من العبوة المختارة"}
            onPress={() => edit({ ...line, unit: false })}
          />
        </>
      )}
    </Card>
  );
}

export function Destination({
  areas,
  provinces,
  area,
  choose,
}: {
  areas: Place[];
  provinces: Place[];
  area: string;
  choose: (p?: Place) => void;
}) {
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(5);
  const selected = areas.find((x) => x.id === area);
  const names = useMemo(() => new Map(provinces.map((p) => [p.id, p.name])), [provinces]);
  const label = (x: Place) => [names.get(x.province_id || ""), x.name].filter(Boolean).join(" · ");
  if (selected) return <Pick title={label(selected)} sub="تغيير وجهة التوصيل" selected onPress={() => choose()} />;
  const words = normalize(search).split(" ");
  const choices = areas.filter((x) => words.every((w) => normalize(label(x)).includes(w)));
  return (
    <Card style={{ gap: 8 }}>
      <Field
        label="لوين التوصيل؟"
        placeholder="المحافظة أو المنطقة، بدون عنوان"
        value={search}
        onChangeText={(t) => {
          setSearch(t);
          setLimit(5);
        }}
        maxLength={60}
      />
      {choices.slice(0, limit).map((x) => (
        <Pick key={x.id} title={label(x)} onPress={() => choose(x)} />
      ))}
      {!choices.length && <Txt>ما لقيت هالمنطقة. تأكدي من الاسم.</Txt>}
      {choices.length > limit && (
        <Button title="مناطق تانية" variant="ghost" onPress={() => setLimit((n) => n + 6)} />
      )}
    </Card>
  );
}

export function Delivery({
  options,
  choice,
  change,
}: {
  options: CheckoutOptions;
  choice: CheckoutChoice;
  change: (c: CheckoutChoice) => void;
}) {
  const shipping = isShipping(options);
  return (
    <Card style={{ gap: 8 }}>
      <Txt kind="heading">{shipping ? shippingLine(options) : "التوصيل والدفع"}</Txt>
      {shipping ? (
        <Txt kind="small">الاستلام من فرع شركة الشحن. رسم التحصيل بيظهر بالحساب.</Txt>
      ) : (
        <>
          <Pick
            title="توصيل عادي"
            selected={choice.mode === "street"}
            onPress={() => change({ ...choice, mode: "street" })}
          />
          {options.door_enabled && (
            <Pick
              title="لباب البيت"
              sub={"أجرة إضافية " + formatMoney(options.door_fee) + " · العنوان بمرحلة التأكيد"}
              selected={choice.mode === "door"}
              onPress={() => change({ ...choice, mode: "door" })}
            />
          )}
        </>
      )}
      {allowedMethods(options).map((method) => (
        <Pick
          key={method}
          title={methodLabel(method, shipping)}
          disabled={method === "shamcash_prepaid" && options.prepaid_ready === false}
          selected={choice.payment === method}
          onPress={() => change({ ...choice, payment: method })}
        />
      ))}
      <Txt kind="small" tone="soft">
        ما تكتبي أي رمز دفع هون.
      </Txt>
    </Card>
  );
}

export function ReviewCards({
  result,
  diff,
  reply,
  setReply,
  onCopy,
  comparison,
  extra,
  applyExtra,
  merged,
}: {
  result: Calculation;
  diff: string[];
  reply: string;
  setReply: (s: string) => void;
  onCopy: () => void;
  comparison?: Quote;
  extra?: () => void;
  applyExtra: () => void;
  merged: boolean;
}) {
  const { q, margin, notes, expressOption } = result;
  const customer = publicSummary(q);
  return (
    <>
      {!!diff.length && (
        <Card tone="gold" style={{ gap: 6 }}>
          <Txt kind="heading">تغيّر الحساب. ما نقلت شي</Txt>
          {diff.map((x) => (
            <Txt key={x}>{x}</Txt>
          ))}
        </Card>
      )}
      <Card style={{ gap: 10 }}>
        <Txt kind="heading" tone="brand">
          {merged ? "بعد الدمج · إلك بس" : "مسودّة منفصلة · إلك بس"}
        </Txt>
        <Txt kind="small" tone="soft">
          تأكّد التوفّر وقت الفحص. هاد مو حجز.
        </Txt>
        {q.items.map((item, i) => (
          <View key={i} style={{ gap: 4 }}>
            <Txt>
              {item.name} × {item.qty}
            </Txt>
            <Row label="سعر الشركة للقطعة" value={formatMoney(item.unit_price - item.profit)} />
            <Row label="ربحك المطبّق للقطعة" value={formatMoney(item.profit)} tone="brand" />
            <Row label="سعر الزبونة للقطعة" value={formatMoney(item.unit_price)} strong />
          </View>
        ))}
        {notes.map((n, i) => (
          <Txt key={i} kind="small" tone="soft">
            {n}
          </Txt>
        ))}
        <Row label="ربحك من الطلب" value={formatMoney(margin)} strong tone="brand" />
        <Row label="المنتجات" value={formatMoney(q.items_total)} />
        {customer.discount > 0 && <Row label="حسم الطلب" value={formatMoney(customer.discount)} />}
        <Row label={customer.shipping ? shippingLine(q) : "التوصيل بعد الحسم"} value={formatMoney(customer.fee)} />
        {customer.collection > 0 && <Row label="رسم التحصيل" value={formatMoney(customer.collection)} />}
        <Row label="المجموع للزبونة" value={formatMoney(customer.total)} strong />
        <Txt kind="small">{customer.payment}</Txt>
        <Txt kind="small" tone="brand">
          {giftNames(q)}
        </Txt>
        {!!expressOption && (
          <Txt kind="small">
            إكسبريس متاح وقت الفحص خلال {expressOption.minutes} دقيقة تقريباً. مع الزيادة على الزبونة بيصير المجموع{" "}
            {formatMoney(expressOption.total)}. اختاريه عند تأكيد الطلب إذا بقي متاح.
          </Txt>
        )}
        {extra && <Button variant="secondary" title="إذا ضفت قطعة، في هدية؟" onPress={extra} />}
        {comparison && (
          <>
            <Row label="مع قطعة إضافية" value={formatMoney(comparison.total)} />
            <Txt>{giftNames(comparison)}</Txt>
            <Button title="عدّلي العدد وراجعي الحساب" variant="secondary" onPress={applyExtra} />
          </>
        )}
      </Card>
      <Card style={{ gap: 10 }} tone="gold">
        <Txt kind="heading">للزبونة · واتساب</Txt>
        <Field
          label="عدّلي الرد قبل النسخ"
          value={reply}
          multiline
          onChangeText={setReply}
          maxLength={1800}
          style={{ minHeight: 164, textAlignVertical: "top" }}
        />
        <Button icon={Copy} title="تحقّقي وانسخي الرد" onPress={onCopy} />
        <Txt kind="small">النسخ بإيدك. ما بينبعت شي تلقائياً.</Txt>
      </Card>
    </>
  );
}
