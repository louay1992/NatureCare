import React, { useEffect, useEffectEvent, useRef, useState } from "react";
import { Clipboard, Platform, Pressable, ScrollView, Switch, useWindowDimensions, View } from "react-native";
import { Check, Download, Share2, Sparkles, Copy, Undo2, Redo2, Maximize2, Minimize2 } from "lucide-react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { PlacePicker } from "@naturecare/ui";
import { Button, Chip, Field, Txt } from "../../design/kit";
import { usePalette } from "../../design/Theme";
import { formatMoney } from "../../design/format";
import { useReducedMotionSetting } from "../../design/motion";
import { ProfitInput } from "../storefront/ProfitInput";
import { purchasePreview } from "../storefront/pricing";
import { designPackage } from "./package";
import { downloadFile } from "../share/ImageSaveSheet";
import { IconButton, rtlRow } from "../storefront/controls";
import { validateSyrianMobile } from "../syrianMobile";
import { rpc } from "../api";
import type { Catalog } from "../model";
import { actions, backgrounds, fonts, formats, layouts } from "../../../../../packages/naturecare-ui/src/studio/design-art.js";
import { art, packet, templateDefaults, words, type Subject, type Draft, type Quote } from "./model";
import { Poster, type Output } from "./Poster";

type Props = {
  retain: () => void;
  subject: Subject;
  draft: Draft;
  patch: (v: Partial<Draft>) => void;
  review: boolean;
  reviewNow: (x: boolean) => void;
  catalog: Catalog;
  name: string;
};
function Options({ items, index, choose }: { items: string[]; index: number; choose: (i: number) => void }) {
  return (
    <View style={[rtlRow, { gap: 6, flexWrap: "wrap" }]}>
      {items.map((x, i) => (
        <Chip key={i} title={x} active={i === index} radio onPress={() => choose(i)} />
      ))}
    </View>
  );
}
function Toggle({ title, value, toggle }: { title: string; value: boolean; toggle: (v: boolean) => void }) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={title}
      onPress={() => toggle(!value)}
      style={({ pressed }) => [rtlRow, { opacity: pressed ? 0.65 : 1, minHeight: 48, gap: 12 }]}
    >
      <Txt style={{ flex: 1 }}>{title}</Txt>
      <View pointerEvents="none">
        <Switch value={value} accessible={false} trackColor={{ true: c.brand, false: c.lineStrong }} />
      </View>
    </Pressable>
  );
}
const modes = ["القالب", "النص", "السعر", "توقيعي"];
const readable = (e: unknown) =>
  e instanceof Error && /[ء-ي]/.test(e.message) ? e.message : "تعذّر إتمام العملية. تحقّقي من الاتصال وأعيدي المحاولة.";
const loadQuote = (d: Draft, s: Subject, signal?: AbortSignal) => rpc<Quote>("marketer_design_quote", packet(d, s), signal);
export function Editor({ retain, subject: s, draft: d, patch, review, reviewNow, catalog, name }: Props) {
  const c = usePalette(),
    window = useWindowDimensions(),
    reduced = useReducedMotionSetting();
  const [undo, setUndo] = useState<Draft[]>([]),
    [redo, setRedo] = useState<Draft[]>([]),
    [zoom, expandZoom] = useState(false),
    [short, shorten] = useState(false);
  const [mode, select] = useState(d.area ? 0 : 2),
    [signed, sign] = useState(false),
    [contact, include] = useState(false),
    [phone, change] = useState("");
  const [status, tell] = useState(""),
    [busy, wait] = useState(false),
    [failure, fail] = useState(""),
    [retry, refresh] = useState(0);
  const [snapshot, replace] = useState<{ key: string; q: Quote } | null>(null),
    [pending, compare] = useState<Quote | null>(null);
  const [more, expand] = useState(false),
    [page, browse] = useState(0),
    [brokenImage, setBrokenImage] = useState("");
  const outputs = useRef<(Output | null)[]>([]),
    scroll = useRef<React.ComponentRef<typeof ScrollView>>(null),
    lock = useRef(false),
    alive = useRef(true);
  const t = s.templates.find((x) => x.id === d.template && x.revision === d.revision) ?? s.templates[0];
  const key = JSON.stringify([d.subject, d.template, d.revision, d.province, d.area, d.amounts, s.offer, s.parts.map((x) => x.qty)]);
  const q = snapshot?.key === key ? snapshot.q : null;
  const choice = words(t),
    num = validateSyrianMobile(phone);
  const signature = [signed ? name.trim() : "", contact && num.valid ? "WhatsApp ‎" + num.canonical : ""].filter(Boolean).join("   ·   ");
  const { a, caption: full, complete } = art(catalog, s, d, t, q, signature);
  const caption = short ? full.split("\n").slice(1).join("\n") : full;
  const height = formats[d.format].height;
  const width = zoom
    ? Math.min(window.width - 34, 692)
    : Math.min(window.width - 52, 380, (Math.max(164, window.height * 0.41) * 1080) / height);
  const error = contact && !num.valid ? num.message : failure;
  const current = t.id === d.template && t.revision === d.revision;
  const artKey = JSON.stringify(a);
  const imageKey = [artKey, d.format, review, retry].join(":");
  const badImage = imageKey === brokenImage;
  const ready = !!q && complete && !badImage && !error && !pending && current;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  // Reset the previous quote before the next selection can be displayed or exported.
  const request = JSON.stringify([key, retry, current]);
  const [lastRequest, setLastRequest] = useState(request);
  if (request !== lastRequest) {
    setLastRequest(request);
    fail("");
    tell("");
    compare(null);
    replace(null);
  }
  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [review]);
  const fetchCurrent = useEffectEvent((signal: AbortSignal) => loadQuote(d, s, signal));
  const saveOffline = useEffectEvent(() => retain());
  useEffect(() => {
    if (!d.area || !current) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const fresh = await fetchCurrent(controller.signal);
        if (!controller.signal.aborted) replace({ key, q: fresh });
      } catch (e) {
        if (!controller.signal.aborted) {
          fail(readable(e));
          if (e instanceof Error && "connection" in e && e.connection) saveOffline();
        }
      }
    }, 280);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, retry, current, d.area]);
  function edit(fields: Partial<Draft>) {
    if (!review) {
      setUndo((x) => [d, ...x].slice(0, 20));
      setRedo([]);
    }
    patch(fields);
    tell("");
    compare(null);
  }
  function panel(i: number) {
    select(i);
    tell("");
    if (i === 0) scroll.current?.scrollTo({ y: 0, animated: !reduced });
  }
  function history(back: boolean) {
    const next = back ? undo[0] : redo[0];
    if (!next) return;
    setUndo(back ? undo.slice(1) : [d, ...undo]);
    setRedo(back ? [d, ...redo] : redo.slice(1));
    patch(next);
    tell("");
    compare(null);
    browse(Math.floor(next.phrase / 6));
  }
  // Exports are always re-quoted. A changed price, composition, photo or
  // expiry invalidates all three sizes and the caption together.
  async function run(action: "review" | "save" | "share" | "all" | "copy") {
    if (lock.current || !ready || !q) return;
    lock.current = true;
    wait(true);
    tell("");
    try {
      const fresh = await loadQuote(d, s);
      if (!alive.current) return;
      if (JSON.stringify(q) !== JSON.stringify(fresh)) {
        compare(fresh);
        reviewNow(false);
        return;
      }
      if (action === "review") {
        expandZoom(false);
        reviewNow(true);
        return;
      }
      if (action === "copy") {
        if (Platform.OS === "web") await navigator.clipboard.writeText(caption);
        else Clipboard.setString(caption);
        tell("نُسخ نص المنشور.");
        return;
      }
      if (action === "all" && Platform.OS === "web") {
        const files = formats.map((_, i) => outputs.current[i]?.browserFile?.()).filter((f): f is File => !!f);
        if (files.length !== 3) throw Error("انتظري اكتمال تجهيز الصور الثلاث.");
        const zip = await designPackage(files, caption);
        if (alive.current) {
          downloadFile(zip);
          tell("تم تجهيز حزمة الصور والنص.");
        }
        return;
      }
      for (const i of action === "all" ? [0, 1, 2] : [d.format]) {
        const out = outputs.current[i];
        if (!out) throw Error("انتظري اكتمال المعاينة.");
        await out.save(action === "share");
      }
      tell(action === "share" ? "" : action === "all" ? "طُلب حفظ الصور الثلاث. تحقّقي من التنزيلات." : "تم تجهيز الصورة للحفظ.");
    } catch (e) {
      if (alive.current) {
        retain();
        fail(readable(e));
        reviewNow(false);
      }
    } finally {
      lock.current = false;
      if (alive.current) wait(false);
    }
  }
  const card = { padding: 14, borderRadius: 18, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, gap: 10 };
  const note = !current
    ? "تغيّر القالب. اختاري الإصدار الجديد."
    : badImage
      ? "تعذّر تحميل صورة. لا يمكن تصدير تصميم ناقص."
      : error ||
        (!d.area
          ? "اختاري منطقة الإعلان لتثبيت السعر والكميّة."
          : !q
            ? "جارٍ التحقّق من السعر والتوفّر…"
            : !complete
              ? "يحتاج المنتج صورة معتمدة في المعرض."
              : "");
  const filtered = d.format;
  return (
    <View style={{ flex: 1 }} pointerEvents={busy ? "none" : "auto"}>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: 28 }}>
        <View style={[rtlRow, { gap: 6, justifyContent: "center" }]}>
          {formats.map(({ name }, i) => (
            <Chip key={name} title={name} active={i === filtered} grow onPress={() => edit({ format: i })} />
          ))}
        </View>
        <Animated.View
          entering={reduced ? undefined : FadeIn.duration(240)}
          key={d.format + ":" + d.theme + ":" + d.layout}
          style={{ alignSelf: "center", borderRadius: 15, overflow: "hidden" }}
        >
          <Poster art={a} width={width} height={height} key={artKey + retry} onError={() => setBrokenImage(imageKey)} />
        </Animated.View>
        <View style={[rtlRow, { justifyContent: "center", gap: 4 }]}>
          <IconButton label={zoom ? "تصغير" : "تكبير"} icon={zoom ? Minimize2 : Maximize2} onPress={() => expandZoom(!zoom)} />
          <Txt kind="small" tone="soft" style={{ flex: 1, textAlign: "center", writingDirection: "ltr" }}>
            ‎1080 × {height} px · PNG
          </Txt>
          {!review && (
            <>
              <IconButton label="تراجع" icon={Undo2} disabled={!undo.length} onPress={() => history(true)} />
              <IconButton label="إعادة" icon={Redo2} disabled={!redo.length} onPress={() => history(false)} />
            </>
          )}
        </View>
        {review ? (
          <>
            <View
              pointerEvents="none"
              style={{ position: "absolute", top: 0, left: 0, opacity: 0, width: 1, height: 1, overflow: "hidden" }}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              {formats.map((f, i) => (
                <Poster
                  key={f.height + artKey}
                  art={a}
                  height={f.height}
                  width={1080}
                  output={(o) => {
                    outputs.current[i] = o;
                  }}
                  onError={() => setBrokenImage(imageKey)}
                />
              ))}
            </View>
            <View style={card}>
              <Txt kind="heading">نص المنشور</Txt>
              <Options items={["ودّي", "مختصر"]} index={Number(short)} choose={(v) => shorten(!!v)} />
              <Txt selectable>{caption}</Txt>
              <Button variant="secondary" title="نسخ النص" disabled={!ready} icon={Copy} onPress={() => void run("copy")} />
            </View>
            <Button
              title={Platform.OS === "web" ? "تنزيل الصور والنص في ملف ZIP" : "حفظ المقاسات الثلاثة"}
              disabled={!ready}
              variant="secondary"
              onPress={() => void run("all")}
            />
            <Button title="العودة للتعديل" variant="ghost" onPress={() => { tell(""); reviewNow(false); }} />
          </>
        ) : (
          <>
            <View style={card}>
              <Txt style={{ fontFamily: "ArabicBold" }}>
                {s.title} {s.badge ? " · " + s.badge : ""}
              </Txt>
              <Txt kind="small" tone="soft">
                {q ? "إجمالي المنتجات " + formatMoney(q.amount) + " · " + q.area : "المعاينة الأولية قبل التحقّق"}
              </Txt>
              <View style={[rtlRow, { gap: 5, flexWrap: "wrap" }]}>
                {modes.map((x, i) => (
                  <Chip key={i} title={x} grow active={mode === i} onPress={() => panel(i)} />
                ))}
              </View>
              {mode === 0 ? (
                <>
                  <Txt>القوالب المعتمدة</Txt>
                  <Options
                    items={s.templates.map((x) => x.spec.title)}
                    index={current ? s.templates.indexOf(t) : -1}
                    choose={(i) => {
                      browse(0);
                      edit(templateDefaults(s.templates[i]));
                    }}
                  />
                  {t.spec.gallery && (
                    <>
                      {!t.spec.background && (
                        <>
                          <Txt>اختاري الخلفية</Txt>
                          <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 9 }}>
                            {backgrounds.slice(0, more ? 30 : 6).map((text, i) => (
                              <Pressable
                                key={i}
                                accessibilityRole="button"
                                accessibilityState={{ selected: d.theme === i }}
                                onPress={() => {
                                  edit({ theme: i });
                                  scroll.current?.scrollTo({ y: 0, animated: !reduced });
                                }}
                                style={({ pressed }) => ({ opacity: pressed ? 0.65 : 1, alignItems: "center", gap: 4 })}
                              >
                                <View
                                  pointerEvents="none"
                                  style={{
                                    padding: 3,
                                    borderWidth: 2,
                                    borderRadius: 14,
                                    overflow: "hidden",
                                    borderColor: d.theme === i ? c.brand : c.line,
                                  }}
                                >
                                  <Poster art={{ ...a, theme: i, signature: "" }} width={78} height={1080} />
                                </View>
                                <Txt kind="small" tone={i === d.theme ? "brand" : "soft"}>
                                  {text}
                                </Txt>
                              </Pressable>
                            ))}
                          </View>
                          <Button small variant="ghost" title={more ? "عرض أقل" : "كل الخلفيات (30)"} onPress={() => expand(!more)} />
                        </>
                      )}
                      <Txt>توزيع العناصر</Txt>
                      <Options items={layouts} index={d.layout} choose={(layout) => edit({ layout })} />
                      <Txt>نمط الكتابة</Txt>
                      <Options items={fonts} index={d.font} choose={(font) => edit({ font })} />
                    </>
                  )}
                  <Txt>حجم العبوة</Txt>
                  <Options
                    items={["صغير", "وسط", "كبير"]}
                    index={[0.7, 0.85, 1].indexOf(d.scale)}
                    choose={(i) => edit({ scale: [0.7, 0.85, 1][i] })}
                  />
                </>
              ) : mode === 1 ? (
                <>
                  <Txt>عنوان الإعلان</Txt>
                  <Options
                    items={choice.slice(page * 6, page * 6 + 6)}
                    index={d.phrase - page * 6}
                    choose={(i) => edit({ phrase: page * 6 + i })}
                  />
                  {choice.length > 6 && (
                    <Button variant="ghost" title="عبارات أخرى" onPress={() => browse((page + 1) % Math.ceil(choice.length / 6))} />
                  )}
                  <Txt>دعوة للطلب</Txt>
                  <Options items={actions} index={d.cta} choose={(cta) => edit({ cta })} />
                </>
              ) : mode === 2 ? (
                <>
                  <Txt kind="small" tone="soft">
                    نراجع التوفّر والسعر لهذه المنطقة فقط، من دون إنشاء طلب أو إضافة أجور توصيل.
                  </Txt>
                  <PlacePicker
                    provinces={catalog.provinces}
                    areas={catalog.areas}
                    province={d.province}
                    area={d.area}
                    labels={{ title: "أين ستعلنين؟" }}
                    onChange={(province, area) => edit({ province, area })}
                  />
                  {s.parts.map(({ p, qty }, i) => {
                    const preview = purchasePreview(p, qty, d.amounts[i] ?? "");
                    return (
                      <View key={p.id} style={{ gap: 6 }}>
                        <Txt>
                          {qty} × {p.name}
                        </Txt>
                        <ProfitInput
                          product={p}
                          hideAmounts={false}
                          value={d.amounts[i] ?? ""}
                          problem={preview.problem}
                          amount={preview.line?.profit}
                          onChange={(v) => edit({ amounts: s.parts.map((_, j) => (i === j ? v : (d.amounts[j] ?? "0"))) })}
                        />
                      </View>
                    );
                  })}
                  <Toggle title="إظهار سعر الزبونة" value={d.prices} toggle={(prices) => edit({ prices })} />
                  {d.prices && <Toggle title="إظهار التوفير والسعر السابق" value={d.savings} toggle={(savings) => edit({ savings })} />}
                </>
              ) : (
                <>
                  <Txt kind="small" tone="soft">
                    يُضاف توقيعك على جهازك للصورة والنص فقط. لا يُحفظ في المسودات.
                  </Txt>
                  <Toggle title={"إظهار اسمي · " + name} value={signed} toggle={sign} />
                  <Toggle
                    title="إضافة واتساب"
                    value={contact}
                    toggle={(v) => {
                      include(v);
                      if (!v) change("");
                    }}
                  />
                  {contact && (
                    <Field
                      label="رقم واتساب"
                      ltr
                      keyboardType="phone-pad"
                      placeholder="09XXXXXXXX"
                      value={phone}
                      onChangeText={change}
                      maxLength={32}
                      error={num.message ?? undefined}
                    />
                  )}
                </>
              )}
            </View>
          </>
        )}
      </ScrollView>
      <View style={{ padding: 12, borderTopWidth: 1, borderColor: c.line, backgroundColor: c.surface, gap: 7 }}>
        {pending ? (
          <>
            <Txt tone="warning">
              تغيّرت تفاصيل الإعلان. السعر السابق {formatMoney(q?.amount ?? 0)} والجديد {formatMoney(pending.amount)}. راجعي الكمية وموعد
              الانتهاء.
            </Txt>
            <Button
              title="اعتماد التحديث وإعادة المعاينة"
              icon={Check}
              onPress={() => {
                replace({ key, q: pending });
                compare(null);
              }}
            />
          </>
        ) : (
          <>
            {!!note && (
              <Txt kind="small" accessibilityLiveRegion="polite" tone="warning">
                {note}
              </Txt>
            )}
            {!!status && (
              <Txt kind="small" accessibilityLiveRegion="polite" tone="success">
                {status}
              </Txt>
            )}
            {failure || badImage ? (
              <Button
                title="إعادة المحاولة"
                onPress={() => {
                  reviewNow(false);
                  refresh(retry + 1);
                }}
              />
            ) : review ? (
              <View style={[rtlRow, { gap: 10 }]}>
                <Button
                  style={{ flex: 1 }}
                  icon={Download}
                  loading={busy}
                  disabled={!ready}
                  testID="studio-download"
                  title="حفظ الصورة"
                  onPress={() => void run("save")}
                />
                <Button
                  style={{ flex: 1 }}
                  icon={Share2}
                  variant="secondary"
                  disabled={!ready}
                  title="مشاركة"
                  onPress={() => void run("share")}
                />
              </View>
            ) : (
              <Button
                loading={busy}
                icon={Sparkles}
                disabled={!ready}
                title="معاينة ومشاركة"
                testID="studio-review"
                onPress={() => void run("review")}
              />
            )}
          </>
        )}
      </View>
    </View>
  );
}
