import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Linking, View } from "react-native";
import { Button, Card, Field, Txt } from "../../design/kit";
import { orderStatusLabel } from "../model";
import { sellingIdea } from "./initiative";
import type { Entry } from "./FollowupDesk";
import { followupService } from "./followupService";
import { whatsappLink } from "../storefront/contact";
import { productIndex } from "../storefront/options";
import { type Plan } from "./Companion";
import { optInKey, rememberDay, permit, readDay, recipient } from "./initiativeService";
import {
  levels,
  families,
  prioritiesFor,
  destination,
  sameStep,
  stepFor,
  type Step,
  type Feed,
  type Level,
} from "./initiative";
import type { Lab, Props } from "./SalesAssistant";

type Day = Props & {
  lab: Lab;
  plan: Plan;
  back: () => void;
  working: boolean;
  warning: string;
  shortcut: (shortcut: NonNullable<Entry["shortcut"]>) => void;
};
type Run = (work: () => Promise<() => void>) => void;
const options = Object.keys(levels) as Level[];
const topics = Object.keys(families) as (keyof typeof families)[];

function Guide({ desk, run, busy }: { desk: Day; run: Run; busy: boolean }) {
  const [query, search] = useState("");
  const dest = destination(query);
  const row = typeof dest === "object" ? desk.orders.filter((o) => o.order_no === dest.ref) : [];
  const canOpen = row.length === 1;
  const labels = {
    orders: "طلباتي",
    watches: "تنبيهات التوفّر",
    ads: "إعلاناتي",
    contacts: "زبوناتي",
    actions: "الإشعارات",
    plus: "مكافآتي",
    wallet: "المحفظة",
  };
  function open(callback: () => void) {
    run(async () => {
      await permit(desk.lab, desk.plan);
      if (canOpen) {
        const { rows } = await followupService.today(desk.lab, row[0].id);
        const live = rows.find((o) => o.id === row[0].id);
        if (!live || live.order_no !== row[0].order_no || live.status !== row[0].status) throw Error();
        await permit(desk.lab, desk.plan);
      }
      return callback;
    });
  }
  return (
    <Card style={{ gap: 10 }}>
      <Txt kind="heading">ودّيني</Txt>
      <Field
        label="وين بدك تروحي؟"
        placeholder="مثلاً، فرجيني الطلب ٤٨٢١ أو وين أرباحي؟"
        value={query}
        maxLength={100}
        onChangeText={search}
      />
      {dest === "gain" ? (
        <>
          <Txt>قصدِك الربح اللي حطيتيه على المنتج، ولا حركة نزلت بحسابك؟</Txt>
          <Button
            title="تسعير المنتجات · الأرباح المحفوظة"
            disabled={busy}
            onPress={() => open(() => desk.openPricing("help"))}
          />
          <Button
            title="كشف المحفظة"
            disabled={busy}
            variant="secondary"
            onPress={() => open(() => desk.visit("wallet"))}
          />
        </>
      ) : typeof dest === "object" ? (
        canOpen ? (
          <>
            <Txt tone="brand">
              طلب {row[0].order_no} · {orderStatusLabel(row[0].status)}
            </Txt>
            <Button
              title="افتحي الطلب وتفاصيله"
              disabled={busy}
              onPress={() => open(() => desk.viewOrder(row[0].id))}
            />
          </>
        ) : (
          <>
            <Txt>ما قدرت حدّد طلب واحد من سجلك. تأكّدي من الرقم أو افتحي طلباتك.</Txt>
            <Button title="طلباتي" disabled={busy} onPress={() => open(() => desk.visit("orders"))} />
          </>
        )
      ) : dest === "goal" ? (
        <Button title="افتحي أهدافي" disabled={busy} onPress={() => open(() => desk.openGoal())} />
      ) : dest === "pricing" ? (
        <Button
          title="ساعديني بالتسعير"
          disabled={busy}
          onPress={() => open(() => desk.openPricing("help"))}
        />
      ) : dest === "products" ? (
        <Button title="افتحي المعرض" disabled={busy} onPress={() => open(desk.openProducts)} />
      ) : dest === "unknown" ? (
        <Txt>عطيني اسم القسم أو رقم الطلب. فيكي ترجعي للبيع والمتابعة لباقي الأسئلة.</Txt>
      ) : dest ? (
        <Button title={labels[dest]} disabled={busy} onPress={() => open(() => desk.visit(dest))} />
      ) : null}
    </Card>
  );
}

function Detail({
  desk,
  feed,
  step,
  busy,
  run,
  close,
}: {
  desk: Day;
  feed: Feed;
  step: Step;
  busy: boolean;
  run: Run;
  close: () => void;
}) {
  const { lab, plan } = desk;
  const [text, edit] = useState(step.message ?? "");
  const [review, preview] = useState("");
  const ev = step.event;
  const ref = { tag: ev.tag, revision: feed.revision, scan: ev.kind === "price" || ev.kind === "offer" };
  function verify(doIt: () => void) {
    run(async () => {
      const fresh = await readDay(lab, plan, "verify", ref);
      if (!sameStep(ev, fresh, feed.revision)) throw Error();
      return doIt;
    });
  }
  function contact() {
    run(async () => {
      const phone = await recipient(lab, plan, ev.tag, feed.revision);
      const url = whatsappLink(phone, text.trim());
      if (!url) throw Error();
      if (!review) return () => preview(phone);
      if (review !== phone) throw Error();
      return () => {
        preview("");
        void Linking.openURL(url).catch(close);
      };
    });
  }
  return (
    <Card style={{ gap: 10 }}>
      <Txt kind="heading">{step.title}</Txt>
      <Txt>{step.why}</Txt>
      <Txt>{step.details}</Txt>
      {ev.kind === "order" ? (
        <>
          <Field
            label="راجعي رسالة المتابعة"
            multiline
            maxLength={500}
            editable={!busy}
            value={text}
            onChangeText={(v) => {
              edit(v);
              preview("");
            }}
          />
          <Txt kind="small">
            {review
              ? "آخر ٤ أرقام للمستلمة " +
                review.slice(-4) +
                " · راجعي الرقم والنص. فتح واتساب بينقل النص إله، والإرسال بإيدك."
              : "تأكّدي من إذن التواصل بخصوص الطلب. ما بنحفظ النص ولا منبعته لمزوّد الذكاء."}
          </Txt>
          <Button
            title={review ? "وافقت على فتح واتساب بهالنص" : "راجعي المستلمة"}
            disabled={busy || !text.trim()}
            onPress={contact}
          />
          <Button
            title="افتحي سجل الطلب"
            disabled={busy}
            variant="secondary"
            onPress={() => verify(() => desk.viewOrder(ev.id))}
          />
        </>
      ) : ev.kind === "goal" ? (
        <>
          <Button title="افتحي الهدف" disabled={busy} onPress={() => verify(() => desk.openGoal(ev.id))} />
          {ev.target > ev.confirmed && (
            <Button
              title="راجعي المنتجات المناسبة"
              disabled={busy}
              variant="secondary"
              onPress={() => verify(desk.openProducts)}
            />
          )}
        </>
      ) : (
        <>
          <Button
            title="افتحي نفس الخيار"
            disabled={busy}
            onPress={() => verify(() => desk.viewProduct(ev.id))}
          />
          {ev.kind === "price" && (
            <Button
              title="راجعي التسعير"
              variant="secondary"
              disabled={busy}
              onPress={() => verify(() => desk.openPricing("help"))}
            />
          )}
          {desk.canDesign(ev.id) && (
            <Button
              title="مراجعة التصميم"
              variant="secondary"
              disabled={busy}
              onPress={() => verify(() => desk.design(ev.id))}
            />
          )}
        </>
      )}
      <Button title="رجوع للخطوات" variant="ghost" disabled={busy} onPress={close} />
    </Card>
  );
}

export function DayDesk(desk: Day) {
  const { lab, plan, catalog, owner, supervisor, context } = desk;
  const key = optInKey(owner, supervisor, catalog.team_id);
  const products = useMemo(() => productIndex(catalog), [catalog]);
  const [data, set] = useState<Feed>();
  const [item, show] = useState<Step>();
  const [more, expand] = useState(false);
  const [message, note] = useState("");
  const [ready, setReady] = useState(false);
  const [pending, wait] = useState(false);
  const busy = pending || desk.working;
  const [ideas, offer] = useState(false);
  const [offset, page] = useState(0);
  const [summary, summarize] = useState<Feed["report"]>();
  const generation = useRef(0);
  const alive = useRef(false),
    flight = useRef(false);
  const run: Run = async (work) => {
    if (flight.current) return;
    const epoch = generation.current;
    flight.current = true;
    wait(true);
    note("");
    try {
      const next = await work();
      if (alive.current && epoch === generation.current) next();
    } catch {
      if (alive.current && epoch === generation.current) {
        set(undefined);
        show(undefined);
        note("تغيّر السجل أو تعذّر التحقّق. أوقفت الاقتراح، حدّثي البيانات.");
      }
    } finally {
      if (alive.current && epoch === generation.current) {
        flight.current = false;
        wait(false);
        setReady(true);
      }
    }
  };
  const snapshot = useCallback(async () => {
    if (!(await permit(lab, plan))) return;
    const settings = await readDay(lab, plan, "settings");
    if (!settings.revision) return settings;
    return readDay(lab, plan, "desk", { scan: true });
  }, [lab, plan]);
  function load() {
    show(undefined);
    summarize(undefined);
    page(0);
    set(undefined);
    run(async () => {
      const v = await snapshot();
      return () => set(v);
    });
  }
  useEffect(() => {
    alive.current = true;
    const ctrl = new AbortController();
    const epoch = generation.current;
    async function loadFirst() {
      await Promise.resolve();
      if (ctrl.signal.aborted) return;
      show(undefined);
      set(undefined);
      summarize(undefined);
      page(0);
      setReady(false);
      wait(false);
      note("");
      const feed = await snapshot();
      if (ctrl.signal.aborted) return;
      set(feed);
      if (context.day && feed) {
        const event = feed.events.find((t) => t.tag === context.day);
        if (event) show(stepFor(event, products, Date.now()));
        else note("تغيّرت الأولويات. خلّينا نراجع آخر تحديث.");
      }
    }
    void loadFirst()
      .catch(() => {
        if (!ctrl.signal.aborted) note("تعذّر تحديث المهام. فيكي تحاولي من جديد.");
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setReady(true);
      });
    return () => {
      generation.current = epoch + 1;
      flight.current = false;
      alive.current = false;
      ctrl.abort();
    };
  }, [snapshot, context.day, products]);
  useEffect(() => {
    if (!data?.revision) return;
    const deadlines = data.events.flatMap((t) => (t.kind === "offer" && t.end ? [Date.parse(t.end)] : []));
    const timeout = setTimeout(
      () => {
        set(undefined);
        show(undefined);
        generation.current++;
        flight.current = false;
        wait(false);
        note("انتهت صلاحية المعاينة. حدّثيها قبل المتابعة.");
      },
      Math.max(0, Math.min(120000, Math.min(Date.parse(data.until), ...deadlines) - Date.now())),
    );
    return () => clearTimeout(timeout);
  }, [data]);
  function configure(level: Level, night: boolean, family?: keyof typeof families) {
    run(async () => {
      if (!data) {
        const r = await lab.permission("consent", "reminder");
        if (!r.ok || !r.reminder || !(await permit(lab, plan))) throw Error();
      }
      const cfg = await readDay(lab, plan, "configure", {
        revision: data?.revision ?? 0,
        level,
        night,
        family,
      });
      await rememberDay(key, cfg);
      const v = await readDay(lab, plan, "desk", { scan: true });
      return () => {
        show(undefined);
        set(v);
        summarize(undefined);
        page(0);
        note("انحفظ اختيارك. المهام العادية بالتطبيق بتضل متاحة.");
      };
    });
  }
  function choose(step: Step, action: "verify" | "later" | "dismiss") {
    if (!data) return;
    run(async () => {
      const t = step.event;
      const fresh = await readDay(lab, plan, action, {
        tag: t.tag,
        revision: data.revision,
        scan: action !== "verify" || t.kind === "price" || t.kind === "offer",
      });
      if (action === "verify") {
        if (!sameStep(t, fresh, data.revision)) throw Error();
        return () => show(step);
      }
      return () => {
        set(fresh);
        page(0);
        summarize(undefined);
        note(
          action === "later"
            ? "أجّلت هالاقتراح لساعة ضمن مدة الإذن."
            : "طويت الاقتراح الحالي. ما تغيّر السجل الأصلي.",
        );
      };
    });
  }
  const idea = ideas && data && sellingIdea(products, Date.parse(data.at));
  const steps = data && prioritiesFor(data, products, Date.parse(data.at), false, offset);
  const hasNext =
    data &&
    steps?.length === 3 &&
    prioritiesFor(data, products, Date.parse(data.at), false, offset + 3).length > 0;
  function daily() {
    if (!data) return;
    run(async () => {
      const v = await readDay(lab, plan, "report");
      if (
        v.revision !== data.revision ||
        !v.report ||
        ![v.report.delivered, v.report.waiting, v.report.confirmed].every(
          (x) => Number.isSafeInteger(x) && x >= 0,
        )
      )
        throw Error();
      return () => summarize(v.report);
    });
  }
  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Txt kind="heading">خطوة اليوم</Txt>
          <Txt kind="small">اقتراحات بدون خصم وحدات</Txt>
        </View>
        <Button title="رجوع" variant="ghost" disabled={busy} onPress={desk.back} />
      </View>
      {(busy || !ready) && <ActivityIndicator accessibilityLabel="عم راجع آخر تحديث" />}
      {!!desk.warning && <Txt accessibilityLiveRegion="polite">{desk.warning}</Txt>}
      {!!message && <Txt accessibilityLiveRegion="polite">{message}</Txt>}
      {ready &&
        (item && data ? (
          <Detail
            key={item.event.tag}
            step={item}
            feed={data}
            busy={busy}
            close={load}
            run={run}
            desk={desk}
          />
        ) : (
          <>
            {!message && !data?.revision ? (
              <Card style={{ gap: 10 }}>
                <Txt kind="heading">بدّك مبادرة على الرئيسية؟</Txt>
                <Txt>
                  بإذنك، منراجع المتابعات والأسعار والأهداف عند تغيّرها. التذكير ضمن التطبيق ولمدة ما بتتجاوز
                  ٢٤ ساعة ضمن موافقة المساعدة. فيكي توقفيه بأي وقت.
                </Txt>
                <Button
                  title="موافقة · مبادرة متوازنة"
                  disabled={busy}
                  onPress={() => configure("balanced", true)}
                />
              </Card>
            ) : null}
            {!!data?.revision && (
              <>
                <Txt kind="small">
                  آخر مراجعة {new Date(data.at).toLocaleTimeString("ar-SY", { timeZone: "Asia/Damascus" })} ·{" "}
                  {levels[data.level]}
                  {data.sleeping ? " · وقت الهدوء" : ""}
                </Txt>
                {!steps?.length && <Txt>ما في خطوة مستعجلة بهالوقت.</Txt>}
                {steps?.length ? (
                  <Button
                    title="معي خمس دقايق · بلّشيني بالأهم"
                    disabled={busy}
                    variant="secondary"
                    onPress={() => choose(prioritiesFor(data, products, Date.parse(data.at))[0], "verify")}
                  />
                ) : null}
                {steps?.map((step) => (
                  <Card key={step.event.tag} style={{ gap: 8 }}>
                    <Txt kind="heading">{step.title}</Txt>
                    <Txt>{step.why}</Txt>
                    <Button title={step.next} disabled={busy} onPress={() => choose(step, "verify")} />
                    <Button
                      title="بعد ساعة"
                      variant="secondary"
                      disabled={busy}
                      onPress={() => choose(step, "later")}
                    />
                    <Button
                      title="مو هلق · طيّ الاقتراح"
                      variant="ghost"
                      disabled={busy}
                      onPress={() => choose(step, "dismiss")}
                    />
                  </Card>
                ))}
                {hasNext && (
                  <Button
                    title="شو نسيت؟ · باقي الخطوات"
                    variant="secondary"
                    disabled={busy}
                    onPress={() => page(offset + 3)}
                  />
                )}
                {offset > 0 && (
                  <Button title="رجوع لأول ثلاث خطوات" variant="ghost" onPress={() => page(0)} />
                )}
                <Button title="تقرير نهاية اليوم" variant="ghost" disabled={busy} onPress={daily} />
                {summary && (
                  <Card style={{ gap: 6 }}>
                    <Txt kind="heading">من أول اليوم بتوقيت دمشق</Txt>
                    <Txt>
                      {summary.delivered} تسليم مؤكد اليوم · {summary.confirmed} طلب تأكّد فيه التواصل
                    </Txt>
                    <Txt>ممكن الطلب ينحسب بالمجموعتين. فتح واتساب لحاله ما بينحسب تواصل.</Txt>
                    <Txt tone="brand">
                      {summary.waiting
                        ? "لسّا في " + summary.waiting + " بانتظار متابعتك. راجعي اللي بقي مفتوح قبل أي تذكير."
                        : "ما في طلب عدم رد بانتظارك حالياً."}
                    </Txt>
                  </Card>
                )}
                <Button
                  title={ideas ? "طيّ دفتر الفرص" : "دفتر الفرص · شو أبيع اليوم؟"}
                  disabled={busy}
                  variant="secondary"
                  onPress={() => offer(!ideas)}
                />
                {ideas && (
                  <Card style={{ gap: 8 }}>
                    {idea ? (
                      <>
                        <Txt kind="heading">{idea.name}</Txt>
                        <Txt>{idea.why}</Txt>
                        <Txt>{idea.story}</Txt>
                        <Txt kind="small">
                          اقتراح محتوى من المعرض. راجعي الخيار وتغطية المنطقة وسعر الزبونة قبل المشاركة.
                        </Txt>
                        <Button
                          title="خلّيني شوف المنتج"
                          disabled={busy}
                          onPress={() =>
                            run(async () => {
                              if (
                                !(await permit(lab, plan)) ||
                                sellingIdea(products, Date.now())?.id !== idea.id
                              )
                                throw Error();
                              return () => desk.viewProduct(idea.id);
                            })
                          }
                        />
                      </>
                    ) : (
                      <Txt>ما عندي ترتيب أو عرض مناسب هلق. فيكي تختاري من المعرض.</Txt>
                    )}
                    <Button
                      title="قارني المنتجات ضمن الميزانية"
                      disabled={busy}
                      variant="secondary"
                      onPress={() => desk.shortcut("sales")}
                    />
                    <Button
                      title="راجعي شغلي · مسودات العروض"
                      disabled={busy}
                      variant="secondary"
                      onPress={() => desk.shortcut("offers")}
                    />
                    <Button
                      title="صمّمي معي"
                      disabled={busy}
                      variant="secondary"
                      onPress={() => desk.shortcut("campaign")}
                    />
                    <Button
                      title="تطوّري معي · تدريب على الاعتراضات"
                      disabled={busy}
                      variant="secondary"
                      onPress={() => desk.shortcut("practice")}
                    />
                    {plan === "warda" && (
                      <>
                        <Button
                          title="تعلّمي من نجاحاتك · مبيعاتي"
                          disabled={busy}
                          variant="secondary"
                          onPress={() => desk.shortcut("personal")}
                        />
                        <Button
                          title="متابعة بعد التسليم"
                          disabled={busy}
                          variant="secondary"
                          onPress={() => desk.shortcut("care")}
                        />
                        {supervisor && (
                          <Button
                            title="فريقي · تدريب واجتماع الأسبوع"
                            disabled={busy}
                            onPress={() => desk.shortcut("team")}
                          />
                        )}
                      </>
                    )}
                  </Card>
                )}
                <Button
                  title={more ? "إخفاء الإعدادات" : "درجة المبادرة وساعات الهدوء"}
                  variant="secondary"
                  disabled={busy}
                  onPress={() => expand(!more)}
                />
                {more && (
                  <Card style={{ gap: 8 }}>
                    <Txt>
                      هادئة للطلبات المستعجلة، متوازنة للطلبات والربح والأهداف، نشيطة بتضيف العروض. «عند
                      الطلب» بتوقف المقاطعات.
                    </Txt>
                    {options.map((l) => (
                      <Button
                        key={l}
                        title={levels[l]}
                        variant={data.level === l ? "primary" : "secondary"}
                        onPress={() => configure(l, data.night)}
                        disabled={busy}
                      />
                    ))}
                    <Button
                      title={(data.night ? "إلغاء" : "تفعيل") + " الهدوء من ٩ المسا لـ٨ الصبح · دمشق"}
                      variant="secondary"
                      onPress={() => configure(data.level, !data.night)}
                      disabled={busy}
                    />
                    {topics.map((f) => (
                      <Button
                        key={f}
                        title={(data.muted.includes(f) ? "استعادة · " : "كتم · ") + families[f]}
                        variant="ghost"
                        disabled={busy}
                        onPress={() => configure(data.level, data.night, f)}
                      />
                    ))}
                    <Button
                      title="سحب إذن التذكير"
                      disabled={busy}
                      variant="secondary"
                      onPress={() =>
                        run(async () => {
                          const r = await lab.permission("revoke", "reminder");
                          if (!r.ok || r.reminder) throw Error();
                          await rememberDay(key, { ...data, level: "manual" });
                          await permit(lab, plan);
                          return () => {
                            set(undefined);
                            expand(false);
                          };
                        })
                      }
                    />
                  </Card>
                )}
              </>
            )}
            <Button title="تحديث الخطوات" variant="ghost" disabled={busy} onPress={load} />
            <Guide desk={desk} busy={busy} run={run} />
          </>
        ))}
    </>
  );
}
