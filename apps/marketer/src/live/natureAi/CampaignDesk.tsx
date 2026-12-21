import React, { useRef, useState } from "react";
import { View, useWindowDimensions, Platform } from "react-native";
import { randomUUID } from "expo-crypto";
import { Asset } from "expo-asset";
import { Button, Card, Field, Txt } from "../../design/kit";
import { formatMoney as money } from "../../design/format";
import type { Product } from "../model";
import { blankChoice, type CheckoutOptions } from "../storefront/checkoutOptions";
import { Poster, type Output } from "../studio/Poster";
import {
  direction,
  sets,
  type Artwork,
} from "../../../../../packages/naturecare-ui/src/studio/design-art.js";
import { Pick, Delivery, Destination } from "./SalesCards";
import { Message, localCopy, type Tools } from "./FollowupKit";
import { FindProduct } from "./OfferBench";
import { empty } from "./message";
import { Funding } from "./Funding";
import { rpc } from "../api";
import type { Capacity } from "./Funding";
import { ReviewProblem } from "./review";
import { saleService } from "./saleService";
import { themeFor, type Audience, type Ad, type Job } from "./expansion";

const plates = [0, 2, 1, 5];
const logo = Asset.fromModule(require("../../../assets/marketer-mark.png"));
const heights = [1080, 1920, 1350];
const formats = ["منشور مربّع", "ستوري", "منشور مقارنة"];
const week = [
  "تعريف بالعبوة",
  "صورة المنتج",
  "جواب لسؤال متكرر",
  "جرّبي النص الأول",
  "مقارنة مع خيار معتمد",
  "جرّبي النص التاني",
  "راجعي صافي التسليم",
];
type Jobs = { rows: Job[] };
export function CampaignDesk({ t }: { t: Tools }) {
  const { desk, book, index } = t;
  const { width } = useWindowDimensions();
  const [item, pick] = useState<Product | undefined>(() =>
    t.initial?.tool === "campaign" && t.product && desk.canDesign(t.product)
      ? index.get(t.product)
      : undefined,
  );
  const [style, theme] = useState(book.style ?? 0);
  const [prev, undo] = useState<number>();
  const [message, type] = useState("");
  const [notice, note] = useState("");
  const [ready, loaded] = useState(false);
  const [failed, fail] = useState(false);
  const [approval, approve] = useState(false);
  const [notify, request] = useState(false);
  const [jobs, list] = useState<Job[]>();
  const [job, setJob] = useState<Job>();
  const [format, change] = useState(t.initial?.story ? 1 : 0);
  const [file, draw] = useState(false);
  const [complete, rendered] = useState(false);
  const [analysis, report] = useState<Audience[]>();
  const [area, place] = useState("");
  const [options, delivery] = useState<CheckoutOptions>();
  const [choice, select] = useState(blankChoice);
  const [audit, result] = useState<{ ad: Ad; total: number; at: string; capacity: Capacity }>();
  const output = useRef<Output>(null);
  const lab = desk.lab,
    warda = desk.plan === "warda",
    io = desk.io ?? saleService;
  const product = item && index.get(item.id);
  const compare = product?.alternatives?.map((id) => index.get(id)).find((x) => x && desk.canDesign(x.id));
  const other = format === 2 ? compare : undefined;
  const photo = (p?: Product) => (p && desk.canDesign(p.id) ? lab.artwork(p) : undefined);
  const src = photo(product),
    alt = photo(other);
  const height = heights[format];
  const art: Artwork | undefined =
    product && src && (format !== 2 || alt)
      ? {
          direction: { ...direction(undefined, "product"), plate: plates[style] },
          images: alt ? [src, alt] : [src],
          framed: alt ? [true, true] : [true],
          logo: Platform.OS === "web" ? logo.uri : logo.localUri || logo.uri,
          headline: other ? "خيارين من ناتشر كير" : "اختيار اليوم",
          detail: other ? product.name + " · " + other.name : product.name,
          theme: 0,
          font: 0,
          layout: 0,
          badge: "",
          cta: "اسأليني عن التوفّر",
          price: "",
          previous: "",
          saving: "",
          secondary: "",
          note: "",
          signature: "NatureCare",
          scale: 1,
        }
      : undefined;
  const [generation, redraw] = useState(0);
  function reset() {
    redraw((x) => x + 1);
    loaded(false);
    fail(false);
    approve(false);
    draw(false);
    rendered(false);
    note("");
  }
  function open(p: Product, next?: Job) {
    reset();
    pick(p);
    change(0);
    setJob(next);
    theme(next?.style ?? book.style ?? 0);
    undo(undefined);
    result(undefined);
    desk.toTop();
  }
  function update(i: number) {
    if (i === style) return;
    reset();
    undo(style);
    theme(i);
    setJob(undefined);
  }
  function work(action: "queue" | "cancel" | "jobs", j?: Job) {
    const key = j?.key ?? randomUUID();
    t.run("sales", async () => {
      const r = await lab.expand<Jobs>(
        action,
        action === "jobs"
          ? {}
          : action === "cancel"
            ? { key }
            : { key, product: product?.id, style, notify, job: warda ? "campaign" : "poster" },
      );
      return () => {
        list(r.rows);
        if (action === "queue") {
          const current = r.rows.find((x) => x.key === key);
          if (current && product) open(product, current);
        }
        if (action === "cancel" && job?.key === key) {
          setJob(undefined);
          reset();
        }
      };
    });
  }
  function checkAd(continueToAds = false) {
    const dest = desk.catalog.areas.find((x) => x.id === area);
    if (!product || !dest?.province_id) return;
    result(undefined);
    t.run("sales", async () => {
      const q = await io.calculate(
        {
          ...empty(),
          intent: "ask",
          area,
          province: dest.province_id!,
          lines: [{ id: product.id, qty: 1, hints: [], term: "" }],
        },
        index,
        choice,
        [],
        desk.supervisor,
      );
      const response = await lab.expand<{ ad: Ad; at: string }>("adReview", { area, product: product.id });
      if (!response.ad) throw new ReviewProblem("تحقّقي من المنطقة.");
      const capacity = await rpc<Capacity>("nature_ai_ad_capacity", {
        p_scope: lab.sellerScope(),
        p_product: product.id,
        p_area: area,
      });
      if (!["ready", "busy", "unknown"].includes(capacity))
        throw new ReviewProblem("تعذّر فحص تغطية المخزون.");
      return () => {
        if (
          continueToAds &&
          audit &&
          response.ad.covered &&
          response.ad.approved &&
          response.ad.meta &&
          capacity === "ready" &&
          audit.total === q.q.total &&
          ready &&
          !failed
        ) {
          desk.visit("ads");
          return;
        }
        result({ ...response, total: q.q.total, capacity });
      };
    });
  }
  function download() {
    if (!job || !product || !art || !approval || !complete) return;
    t.run("sales", async () => {
      if (!desk.canDesign(product.id) || src !== photo(index.get(job.product)))
        throw new ReviewProblem("تغيّر المنتج. راجعي الصورة.");
      const saved = await lab.expand<Jobs>("finish", { key: job.key });
      const current = saved.rows.find((x) => x.key === job.key);
      if (current?.state !== "done") throw new ReviewProblem("توقّفت المهمة. راجعي السجل.");
      return () => {
        setJob(current);
        list(saved.rows);
        void output.current
          ?.save(false)
          .then(() => note(notify ? "خلص التصميم. راجعي الملف بجهازك." : "تجهّز الملف."))
          .catch(() => note("تعذّر حفظ الملف. فيكي تعيدي التنزيل من نفس المهمة."));
      };
    });
  }
  const resume = book.weekly && index.get(book.weekly.product);
  return (
    <>
      <Txt kind="heading">صمّمي معي</Txt>
      <Txt>منستخدم صور العبوات وقوالب المصنع المعتمدة. البطاقة بلا سعر حتى ما توعدي الزبونة بسعر قديم.</Txt>
      {!product ? (
        <>
          <FindProduct t={t} pick={(p) => open(p)} />
          {warda && resume && (
            <Pick title="كمّلي خطة الأسبوع" sub={resume.name} onPress={() => open(resume)} />
          )}
        </>
      ) : (
        <>
          <Button
            variant="ghost"
            title="اختاري منتج تاني"
            onPress={() => {
              pick(undefined);
              setJob(undefined);
              reset();
            }}
          />
          <Txt tone="brand">{product.name}</Txt>
          {art && !failed ? (
            <View style={{ alignItems: "center" }}>
              <Poster
                key={JSON.stringify(art) + height + ":" + generation}
                art={art}
                height={height}
                width={Math.min(width - 96, 300)}
                onReady={() => loaded(true)}
                onError={() => fail(true)}
              />
            </View>
          ) : (
            <Txt>
              {format === 2
                ? "ما في بديل معتمد بصورتين للمقارنة."
                : "ما قدرت جهّز صورة معتمدة. نص المنشور بعدها معك."}
            </Txt>
          )}
          {file && art && !failed && (
            <View
              pointerEvents="none"
              style={{ position: "absolute", width: 1, height: 1, opacity: 0, overflow: "hidden" }}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              <Poster
                key={JSON.stringify(art) + height + ":" + generation}
                art={art}
                width={1080}
                height={height}
                output={output}
                onReady={() => rendered(true)}
                onError={() => fail(true)}
              />
            </View>
          )}
          {warda &&
            formats.map((name, i) => (
              <Pick
                key={name}
                title={name + " · 1080 × " + heights[i]}
                selected={format === i}
                disabled={i === 2 && !photo(compare)}
                onPress={() => {
                  if (i !== format) {
                    reset();
                    change(i);
                  }
                }}
              />
            ))}
          <Field
            label="كيف بتحبّي الخلفية؟"
            placeholder="مثلاً بدّي وردي أو أخضر أو ليلي أو ذهبي"
            value={message}
            onChangeText={type}
            maxLength={80}
          />
          <Button
            title="عدّلي الخلفية"
            onPress={() => {
              const n = themeFor(message);
              if (n === null) note("جرّبي وردي أو أخضر أو ليلي أو ذهبي.");
              else update(n);
            }}
          />
          <Txt>الخلفية · {sets[plates[style]][0]}</Txt>
          {prev != null && (
            <Button variant="ghost" title="رجّعي الخلفية السابقة" onPress={() => update(prev)} />
          )}
          {warda && (
            <Button
              variant="secondary"
              title="احفظي هالأسلوب عالجهاز"
              onPress={() => void t.session.task(() => t.save({ ...book, style }, "حفظت الأسلوب."))}
            />
          )}
          <Txt kind="small">
            {warda ? "١٢ نتيجة باليوم. المقاسات لنفس المهمة بتنحسب مرّة." : "تصميمين باليوم."} الحفظ
            النهائي بعد مراجعتك.
          </Txt>
          {!job ? (
            <>
              <Pick title="نبّهيني باكتمال الملف هون" selected={notify} onPress={() => request(!notify)} />
              <Button
                disabled={!ready || failed || !art}
                title="ضيفي لمهام التصميم"
                onPress={() => work("queue")}
              />
            </>
          ) : (
            <>
              <Pick
                title="راجعت العربي والشعار والعبوة وتأكدت ما في سعر أو ادعاء مضلّل"
                selected={approval}
                onPress={() => approve(!approval)}
              />
              {!file ? (
                <Button
                  title="جهّزي ملف هالمقاس"
                  disabled={!approval || !ready || failed || !art}
                  onPress={() => draw(true)}
                />
              ) : (
                <Button
                  title={complete ? "حفظ الصورة" : "عم جهّز الصورة…"}
                  disabled={!approval || !complete || failed}
                  onPress={download}
                />
              )}
            </>
          )}
          {!!notice && (
            <Txt tone="brand" accessibilityLiveRegion="polite">
              {notice}
            </Txt>
          )}
          <Message
            key={"a" + product.id}
            caption="النص الأول · سؤال"
            initial={"عم تدوّري على " + product.name + "؟ ابعتيلي منطقتك لنتأكّد من التوفّر والأجرة."}
            copy={(s) => localCopy(t, "sales", s)}
          />
          {warda && (
            <>
              <Message
                key={"b" + product.id}
                caption="النص التاني · دعوة"
                initial={product.name + " من ناتشر كير. احكيلي إذا بتحبّي نراجع تفاصيل العبوة سوا."}
                copy={(s) => localCopy(t, "sales", s)}
              />
              <Txt kind="heading">خطة الأسبوع</Txt>
              {week.map((name, i) => {
                const step = book.weekly?.product === product.id ? book.weekly.step : 0;
                return (
                  <Pick
                    key={name}
                    title={"يوم " + (i + 1) + " · " + name}
                    selected={step > i}
                    disabled={i !== step}
                    onPress={() =>
                      void t.session.task(() =>
                        t.save(
                          { ...book, weekly: { product: product.id, style, step: i + 1 } },
                          "حفظت الخطوة.",
                        ),
                      )
                    }
                  />
                );
              })}
              <Button
                variant="secondary"
                title="راجعي أثر الحملات الموثّقة"
                onPress={() =>
                  t.run("sales", async () => {
                    const reportData = await lab.expand<{ rows: Audience[] }>("campaign");
                    return () => report(reportData.rows);
                  })
                }
              />
              {analysis && (
                <Txt>آخر ٣٠ يوم · خمس طلبات موثّقة للحملة عالأقل. ما منقدر ننسب الفرق للنص لحاله.</Txt>
              )}
              {analysis?.length === 0 && <Txt>ما في عيّنة كافية بإسناد معتمد.</Txt>}
              {analysis?.map((x, i) => (
                <Txt key={i}>
                  {x.title} · {x.delivered} مسلّم من {x.samples}
                  {x.net != null && !desk.hidden ? " · بعد المرتجع " + money(x.net) : ""}
                </Txt>
              ))}
              <Txt kind="heading">قبل تمويل الإعلان</Txt>
              <Destination
                provinces={desk.catalog.provinces}
                areas={desk.catalog.areas}
                area={area}
                choose={(x) => {
                  place(x?.id || "");
                  result(undefined);
                  delivery(undefined);
                  select(blankChoice());
                  if (x)
                    t.run("sales", async () => {
                      const o = await io.options(x.id);
                      return () => delivery(o ?? undefined);
                    });
                }}
              />
              {options && (
                <>
                  <Delivery
                    options={options}
                    choice={choice}
                    change={(v) => {
                      result(undefined);
                      select(v);
                    }}
                  />
                  <Button title="افحصي المنطقة والسعر والمخزون" onPress={() => checkAd()} />
                </>
              )}
              {audit && (
                <Card style={{ gap: 7 }}>
                  <Txt>
                    أجرة وسعر القطعة بالمجموع {money(audit.total)} ·{" "}
                    {new Date(audit.at).toLocaleString("ar-SY")}
                  </Txt>
                  <Txt>
                    {audit.ad.covered ? "المنطقة مغطّاة" : "التغطية غير مؤكدة"} ·{" "}
                    {audit.ad.meta ? "في صفحة موثّقة، راجعي الصفحة المختارة" : "تفويض Meta ناقص"}
                  </Txt>
                  <Txt>
                    {audit.ad.approved && ready && !failed ? "صورة من الكتالوج" : "الصورة بحاجة مراجعة"} ·
                    راجعي الادعاءات يدوياً قبل أي تمويل.
                  </Txt>
                  <Funding
                    key={audit.at}
                    capacity={audit.capacity}
                    eligible={audit.ad.covered && audit.ad.meta && audit.ad.approved && ready && !failed}
                    review={() => checkAd(true)}
                  />
                </Card>
              )}
            </>
          )}
        </>
      )}
      <Button variant="secondary" title="المهام المحفوظة واستئناف العمل" onPress={() => work("jobs")} />
      {jobs?.length === 0 && <Txt>ما في مهام حالياً.</Txt>}
      {jobs?.map((j) => (
        <Card key={j.key} style={{ gap: 6 }}>
          <Txt>
            {index.get(j.product)?.name || "منتج غير متاح"} ·{" "}
            {j.state === "done" ? "مكتملة" : j.state === "waiting" ? "بانتظارك" : "ملغاة"}
          </Txt>
          <Txt kind="small">لغاية {new Date(j.expires).toLocaleString("ar-SY")}</Txt>
          {j.state !== "cancelled" && index.has(j.product) && (
            <Button
              title="استئناف التصميم"
              onPress={() => {
                open(index.get(j.product)!, j);
                request(j.notify);
              }}
            />
          )}
          {j.state === "waiting" && (
            <Button title="إلغاء المهمة" variant="ghost" onPress={() => work("cancel", j)} />
          )}
        </Card>
      ))}
    </>
  );
}
