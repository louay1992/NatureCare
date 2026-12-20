import React, { useEffect, useEffectEvent, useRef, useState } from "react";
import { Clipboard, Platform, Pressable, ScrollView, Switch, useWindowDimensions, View } from "react-native";
import { Check, Download, Share2, Sparkles, Copy, Undo2, Redo2, Maximize2, Minimize2 } from "lucide-react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { advertisedOrder, type AdvertisedOrder } from "./price";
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
import { actions, backgrounds, fonts, formats, layouts, sets } from "../../../../../packages/naturecare-ui/src/studio/design-art.js";
import { art, packet, templateDefaults, words, type Subject, type Draft, type Quote } from "./model";
import { Image } from "expo-image";
import { plates } from "./plates";
import { pickLogo, releaseLogo } from "./identity";
import { Poster, type Output } from "./Poster";

type Props = {
  remember: (ad: AdvertisedOrder) => void;
  order?: (ad: AdvertisedOrder) => void;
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
async function loadQuote(d: Draft, s: Subject, signal?: AbortSignal) {
  const request = packet(d, s);
  const supervisor = s.templates.find((t) => t.id === d.template && t.revision === d.revision)?.supervisor;
  const q = await rpc<Quote>(supervisor ? "supervisor_design_quote" : "marketer_design_quote", request, signal);
  if (
    ![q?.goods, q?.minimum_delivery, q?.included_delivery, q?.amount].every((n) => Number.isFinite(n) && n >= 0) ||
    q.included_delivery < q.minimum_delivery ||
    (request.p_delivery ?? q.minimum_delivery) !== q.included_delivery ||
    (q.free_delivery && q.included_delivery > 0) ||
    Math.round(100 * (q.goods + q.included_delivery)) !== Math.round(100 * q.amount)
  )
    throw Error("تعذّر التحقّق من الإجمالي مع التوصيل. أعيدي المحاولة.");
  return q;
}
export function Editor({ remember, order, retain, subject: s, draft: d, patch, review, reviewNow, catalog, name }: Props) {
  const c = usePalette(),
    window = useWindowDimensions(),
    reduced = useReducedMotionSetting();
  const [undo, setUndo] = useState<Draft[]>([]),
    [redo, setRedo] = useState<Draft[]>([]),
    [zoom, expandZoom] = useState(false),
    [short, shorten] = useState(false);
  const [mode, select] = useState(0),
    [signed, sign] = useState(false),
    [displayName, rename] = useState(() => name.slice(0, 32)),
    [logo, setLogo] = useState<string>(),
    [logoError, showLogoError] = useState(""),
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
  // Export in sequence. No full-resolution canvases are allocated just to review.
  const [job, render] = useState<{ height: number; ready: () => void; failed: () => void } | null>(null);
  const output = useRef<Output | null>(null),
    cancel = useRef<(() => void) | null>(null),
    scroll = useRef<React.ComponentRef<typeof ScrollView>>(null),
    lock = useRef(false),
    alive = useRef(true);
  const t = s.templates.find((x) => x.id === d.template && x.revision === d.revision) ?? s.templates[0];
  const key = JSON.stringify([
    d.subject,
    d.template,
    d.revision,
    d.delivery,
    d.amounts,
    s.offer,
    s.parts.map(({ p, qty }) => [p.id, qty, p.price, p.max_profit]),
  ]);
  const q = snapshot?.key === key ? snapshot.q : null;
  // Reuse exactly the paid rows sent to the server. Never infer a zero
  // profit for a changed catalogue, or copy a gift into the paid cart.
  let ad: AdvertisedOrder | null = null;
  if (q && d.prices) {
    try {
      ad = advertisedOrder(s.title, packet(d, s).p_items, q);
    } catch {
      /* The draft is no longer valid. Re-quotation below reports the reason. */
    }
  }
  const choice = words(t, s),
    num = validateSyrianMobile(phone);
  const signature = [signed ? displayName.trim() : "", contact && num.valid ? "WhatsApp ‎" + num.canonical : ""]
    .filter(Boolean)
    .join("   ·   ");
  const { a, caption: full, complete } = art(catalog, s, d, t, q, signature, logo);
  const caption = short ? full.split("\n").slice(1).join("\n") : full;
  const height = formats[d.format].height;
  const width = zoom
    ? Math.min(window.width - 34, 692)
    : Math.min(window.width - 52, 380, (Math.max(164, window.height * 0.41) * 1080) / height);
  const error = signed && !displayName.trim() ? "أدخلي الاسم الذي سيظهر على الإعلان." : contact && !num.valid ? num.message : failure;
  const current = t.id === d.template && t.revision === d.revision;
  const artKey = JSON.stringify(a);
  const imageKey = [artKey, d.format, review, retry].join(":");
  const badImage = imageKey === brokenImage;
  const ready = !!q && complete && !badImage && !error && !pending && current;
  useEffect(() => () => releaseLogo(logo), [logo]);
  async function selectLogo() {
    showLogoError("");
    try {
      const value = await pickLogo();
      if (!alive.current) return releaseLogo(value);
      if (value) setLogo(value);
    } catch (e) {
      if (alive.current) showLogoError(readable(e));
    }
  }
  function prepare(height: number) {
    return new Promise<Output>((resolve, reject) => {
      const failed = () => {
        clearTimeout(timer);
        reject(Error("تعذّر تجهيز الصورة. تحقّقي من اتصالك والصور المختارة."));
      };
      const timer = setTimeout(failed, 20000);
      cancel.current = failed;
      render({
        height,
        failed,
        ready: () => {
          clearTimeout(timer);
          if (!output.current || !alive.current) return failed();
          resolve(output.current);
        },
      });
    });
  }
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      cancel.current?.();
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
    if (!current) return;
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
  }, [key, retry, current]);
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
        if (ad) remember(ad);
        tell("نُسخ نص المنشور.");
        return;
      }
      if (action === "all" && Platform.OS === "web") {
        const files: File[] = [];
        for (const f of formats) {
          if (!alive.current) return;
          tell("تجهيز الصورة " + (files.length + 1) + " من ٣");
          const prepared = await prepare(f.height);
          const png = prepared.browserFile?.();
          if (!png) throw Error("تعذّر تجهيز الصورة.");
          files.push(png);
        }
        render(null);
        const zip = await designPackage(files, caption);
        if (alive.current) {
          downloadFile(zip);
          if (ad) remember(ad);
          tell("تم تجهيز حزمة الصور والنص.");
        }
        return;
      }
      for (const i of action === "all" ? [0, 1, 2] : [d.format]) {
        if (!alive.current) return;
        const out = await prepare(formats[i].height);
        await out.save(action === "share");
      }
      if (ad) remember(ad);
      tell(action === "share" ? "" : action === "all" ? "طُلب حفظ الصور الثلاث. تحقّقي من التنزيلات." : "تم تجهيز الصورة للحفظ.");
    } catch (e) {
      if (alive.current) {
        retain();
        tell("");
        fail(readable(e));
        reviewNow(false);
      }
    } finally {
      lock.current = false;
      cancel.current = null;
      if (alive.current) {
        render(null);
        wait(false);
      }
    }
  }
  const card = { padding: 14, borderRadius: 18, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, gap: 10 };
  const note = !current
    ? "تغيّر القالب. اختاري الإصدار الجديد."
    : badImage
      ? "تعذّر تحميل صورة. لا يمكن تصدير تصميم ناقص."
      : error || (!q ? "جارٍ التحقّق من السعر والتوفّر…" : !complete ? "يحتاج المنتج صورة معتمدة في المعرض." : "");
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
              {job && (
                <Poster
                  key={job.height}
                  art={a}
                  height={job.height}
                  width={1080}
                  output={output}
                  onReady={job.ready}
                  onError={job.failed}
                />
              )}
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
            {order && ad && (
              <Button
                title="إنشاء طلب بسعر الإعلان"
                variant="secondary"
                disabled={!ready || busy}
                onPress={() => {
                  if (ad) order(ad);
                }}
              />
            )}
            <Button
              title="العودة للتعديل"
              variant="ghost"
              onPress={() => {
                tell("");
                reviewNow(false);
              }}
            />
          </>
        ) : (
          <>
            <View style={card}>
              <Txt style={{ fontFamily: "ArabicBold" }}>
                {s.title} {s.badge ? " · " + s.badge : ""}
              </Txt>
              <Txt kind="small" tone="soft">
                {q ? "السعر شامل التوصيل " + formatMoney(q.amount) : "المعاينة الأولية قبل التحقّق"}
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
                  {a.direction && (
                    <>
                      <Txt>
                        {s.category || "تشكيلة العناية"} · {sets[a.direction.plate][0]}
                      </Txt>
                      {t.spec.gallery && (
                        <View style={[rtlRow, { gap: 8, flexWrap: "wrap" }]}>
                          <Chip title="حسب التصنيف" active={(d.plate ?? -1) === -1} onPress={() => edit({ plate: -1 })} />
                          {sets.map(([label], i) => (
                            <Pressable
                              key={label}
                              accessibilityRole="button"
                              accessibilityLabel={label}
                              accessibilityState={{ selected: d.plate === i }}
                              style={({ pressed }) => ({ opacity: pressed ? 0.65 : 1, width: 86, alignItems: "center", gap: 4 })}
                              onPress={() => {
                                edit({ plate: i });
                                scroll.current?.scrollTo({ y: 0, animated: !reduced });
                              }}
                            >
                              <View
                                style={{ borderRadius: 14, padding: 3, borderWidth: 2, borderColor: d.plate === i ? c.brand : c.line }}
                              >
                                <Image
                                  source={plates[i]}
                                  accessible={false}
                                  contentFit="cover"
                                  style={{ width: 72, height: 72, borderRadius: 9 }}
                                />
                              </View>
                              <Txt kind="small" tone={d.plate === i ? "brand" : "soft"}>
                                {label}
                              </Txt>
                            </Pressable>
                          ))}
                        </View>
                      )}
                      {a.framed?.some(Boolean) && (
                        <Txt kind="small" tone="soft">
                          تظهر الصورة الأصلية داخل إطار لحين اعتماد الصورة المفرّغة.
                        </Txt>
                      )}
                    </>
                  )}
                  {t.spec.gallery && !a.direction && (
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
                                  <Poster art={{ ...a, theme: i, signature: "", logo: undefined }} width={78} height={1080} />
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
                  <View style={{ backgroundColor: c.brandSoft, borderRadius: 16, padding: 12, gap: 8 }}>
                    <Txt kind="heading">أجرة التوصيل</Txt>
                    <Txt kind="small">
                      {q
                        ? q.free_delivery
                          ? "التوصيل مجاني ضمن العرض."
                          : "الحد الأدنى المتاح " + formatMoney(q.minimum_delivery)
                        : "نراجع الأجرة والتوفّر مع السلة."}
                    </Txt>
                    {(!q?.free_delivery || d.delivery != null) && (
                      <View style={[rtlRow, { gap: 6 }]}>
                        <Chip title="تلقائية" active={d.delivery == null} radio onPress={() => edit({ delivery: null })} />
                        <Chip
                          title="أحدّد المبلغ"
                          active={d.delivery != null}
                          radio
                          onPress={() => {
                            if (!q?.free_delivery) edit({ delivery: String(q?.included_delivery ?? d.delivery ?? "") });
                          }}
                        />
                      </View>
                    )}
                    {d.delivery != null && (
                      <Field
                        label="أجرة التوصيل بالليرة"
                        keyboardType="decimal-pad"
                        ltr
                        value={d.delivery}
                        maxLength={18}
                        onChangeText={(delivery) => edit({ delivery })}
                      />
                    )}
                    {q && (
                      <>
                        <Txt kind="small">المنتجات بعد الخصم {formatMoney(q.goods)}</Txt>
                        <Txt kind="small">أجرة التوصيل {formatMoney(q.included_delivery)}</Txt>
                        <Txt tone="brand" kind="heading">
                          الإجمالي {formatMoney(q.amount)}
                        </Txt>
                      </>
                    )}
                    <Txt kind="small" tone="soft">
                      تُضاف الأجرة مرة واحدة للإعلان. عند إنشاء طلب منه، نطابق الإجمالي مع عنوان الزبونة قبل التأكيد.
                    </Txt>
                  </View>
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
                  {signed && (
                    <Field
                      label="الاسم على الإعلان"
                      value={displayName}
                      onChangeText={(text) => rename(text.replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, ""))}
                      maxLength={32}
                    />
                  )}
                  <Button variant="secondary" title={logo ? "تغيير شعاري" : "إضافة شعاري"} onPress={() => void selectLogo()} />
                  {logo && (
                    <Button
                      variant="ghost"
                      title="إزالة شعاري"
                      onPress={() => {
                        setLogo(undefined);
                        showLogoError("");
                      }}
                    />
                  )}
                  <Txt kind="small" tone={logoError ? "warning" : "soft"}>
                    {logoError || "استخدمي شعاراً تملكين حق عرضه. يظهر في الصورة فقط."}
                  </Txt>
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
              تغيّر السعر أو العرض. الإجمالي السابق {formatMoney(q?.amount ?? 0)} والجديد {formatMoney(pending.amount)}. راجعي الكمية
              وموعد الانتهاء.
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
