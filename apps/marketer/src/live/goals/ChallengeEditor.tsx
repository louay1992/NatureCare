import { sharedSalesWeb } from "../salesPlatform";
import { supervisorApp } from "../variant";
// «تحدّي الفريق» · the supervisor writes a challenge: its name, what the team is asked for, the prize she pays, and the
// three moments, each with its own day and hour in Damascus time: the run first, then when joining closes, which is at
// half the run at the latest (the form says that moment as she picks the run). Saving a draft holds no money: the hold happens only
// when she announces it after the check (ChallengeCheck). The draft keeps one id from the first save, so a reply that
// was lost is answered by sending the same draft again, never by a second one (motion map rows 11–13).
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { Check, ChevronLeft, Package, Search } from "lucide-react-native";
import { TeamChoices } from "../supervisor/TeamPicker";
import { ChoiceCards, SkeletonBlock, useToast } from "@naturecare/ui";
import { Banner, Button, Field, Txt } from "../../design/kit";
import { useNotify } from "../../design/Feedback";
import { formatMoney } from "../../design/format";
import { themedStyles, usePalette } from "../../design/Theme";
import { font, space, touch } from "../../design/tokens";
import { service } from "../api";
import type { Product } from "../model";
import { amountTyping, formatAmountText, rawAmountText } from "../screens/wallet/amountInput";
import { rtlRow, Sheet } from "../storefront/controls";
import { DraftEligibility } from "./ChallengeEligibility";
import { ChallengeScheduleFields } from "./ChallengeScheduleFields";
import { saveChallenge } from "./api";
import {
  challengeDraftProblem, challengeGoalLine, challengePayload, draftOf, marketersCount, METRIC_CHOICES, needsProduct, newChallengeDraft,
  type Challenge, type ChallengeDraft, type ChallengesPage,
} from "./challenge";
import { problemOf, SheetHeading, serverNow, type Problem } from "./ChallengeParts";

type InputNode = { setSelection?: (start: number, end: number) => void; setSelectionRange?: (start: number, end: number) => void };
const same = (a: ChallengeDraft, b: ChallengeDraft) => (Object.keys(a) as (keyof ChallengeDraft)[]).every((key) => String(a[key]) === String(b[key]));
const PRODUCT_ROWS = 40;
type FormField = "title" | "target" | "product" | "min_qty" | "prize" | "moments";
/** Which field the first problem of the draft belongs to, so it is also written under that field. */
function problemField(problem: string | null): FormField | null {
  if (!problem) return null;
  if (/اسم/.test(problem)) return "title";
  if (/هدف التحدّي/.test(problem)) return "target";
  if (/منتج/.test(problem)) return "product";
  if (/أقل كمية/.test(problem)) return "min_qty";
  if (/جائزة/.test(problem)) return "prize";
  return "moments";
}

/** A whole number as she types it, grouped by thousands; the form keeps the plain digits. */
function NumberField({ label, raw, onRaw, suffix, hint, error, editable }: { label: string; raw: string; onRaw: (raw: string) => void; suffix?: string; hint?: string; error?: string; editable: boolean }) {
  const input = useRef<React.ComponentRef<typeof TextInput> | null>(null);
  const plain = rawAmountText(raw).split(".")[0];
  const [shown, setShown] = useState(() => ({ text: formatAmountText(plain), caret: null as number | null }));
  if (rawAmountText(shown.text) !== plain) setShown({ text: formatAmountText(plain), caret: null });
  useEffect(() => {
    if (shown.caret == null) return;
    const node = input.current as unknown as InputNode | null;
    if (node?.setSelection) node.setSelection(shown.caret, shown.caret);
    else node?.setSelectionRange?.(shown.caret, shown.caret);
  }, [shown]);
  return <Field label={label} ltr suffix={suffix} hint={hint} error={error} value={shown.text} keyboardType="number-pad" inputRef={input} maxLength={15} editable={editable}
    onChangeText={(next) => { const typed = amountTyping(shown.text, next.replace(/[.٫]/g, "")); setShown({ text: typed.text, caret: typed.caret }); onRaw(typed.raw); }}
    style={{ textAlign: "right", fontFamily: font.bold }} />;
}

/** The product of a product challenge: chosen from the catalogue in a searchable sheet. */
function ProductField({ product, onPick, disabled, error }: { product: { id: string; name: string } | null; onPick: (product: { id: string; name: string }) => void; disabled: boolean; error?: string }) {
  const color = usePalette();
  const s = useStyles();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [load, setLoad] = useState<{ products?: Product[]; error?: string }>({});
  const [attempt, setAttempt] = useState(0);
  const close = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!open) return;
    let current = true;
    void service.catalog(undefined, supervisorApp || sharedSalesWeb).then((catalog) => { if (current) setLoad({ products: catalog.products }); })
      .catch(() => { if (current) setLoad({ error: "تعذّر تحميل المنتجات الآن. تحققي من الإنترنت وأعيدي المحاولة." }); });
    return () => { current = false; };
  }, [open, attempt]);
  const matches = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("ar");
    return (load.products ?? []).filter((p) => !q || p.name.toLocaleLowerCase("ar").includes(q));
  }, [load.products, query]);
  // A long catalogue is narrowed by the search, not scrolled: the sheet draws the first results only.
  const found = matches.slice(0, PRODUCT_ROWS);
  return (
    <View style={s.group}>
      <Txt kind="small" tone="soft">منتج التحدّي</Txt>
      <Pressable accessibilityRole="button" accessibilityLabel="منتج التحدّي" accessibilityValue={{ text: product?.name || "لم يُختر منتج" }} accessibilityState={{ expanded: open, disabled }}
        disabled={disabled} onPress={() => { setQuery(""); setOpen(true); }} style={({ pressed }) => [s.field, !!error && s.fieldError, pressed && s.pressed]}>
        <Package size={19} color={color.brand} aria-hidden />
        <Txt kind="small" tone={product ? "ink" : "soft"} style={s.flex}>{product?.name || "اختاري منتجاً"}</Txt>
        <ChevronLeft size={18} color={color.inkSoft} aria-hidden />
      </Pressable>
      {!!error && <Txt kind="caption" tone="danger">{error}</Txt>}
      {open && (
        <Sheet title="منتج التحدّي" expanded onClose={() => setOpen(false)} closeRef={close}>
          <Field label="ابحثي باسم المنتج" hideLabel placeholder="ابحثي باسم المنتج" icon={Search} value={query} onChangeText={setQuery} returnKeyType="search" />
          {load.error ? <Banner tone="warning" animate={false} message={load.error} action={{ title: "إعادة تحميل المنتجات", onPress: () => { setLoad({}); setAttempt((n) => n + 1); } }} />
            : !load.products ? <View style={s.rows} accessibilityLabel="تُحمَّل المنتجات" accessible>{[0, 1, 2, 3].map((i) => <SkeletonBlock key={i} height={touch + 8} />)}</View>
              : found.length === 0 ? <Txt kind="small" tone="soft" style={s.center}>{query.trim() ? `لا منتج باسم «${query.trim()}». جرّبي كلمة أقصر.` : "لا منتجات معروضة للبيع الآن."}</Txt>
                : (
                  <View style={s.rows} accessibilityRole="radiogroup" accessibilityLabel="المنتجات">
                    {found.map((p) => {
                      const on = p.id === product?.id;
                      return (
                        <Pressable key={p.id} accessibilityRole="radio" accessibilityLabel={`${p.name}، ${formatMoney(p.price)}`} accessibilityState={{ checked: on }} aria-checked={on}
                          onPress={() => { onPick({ id: p.id, name: p.name }); close.current?.(); }} style={({ pressed }) => [s.product, on && s.productOn, pressed && s.pressed]}>
                          <View style={s.flex}>
                            <Txt kind="small" style={s.bold}>{p.name}</Txt>
                            <Txt kind="caption" tone="soft" style={s.figures}>{formatMoney(p.price)}</Txt>
                          </View>
                          {on && <Check size={20} color={color.brand} strokeWidth={2.4} aria-hidden />}
                        </Pressable>
                      );
                    })}
                    {matches.length > found.length && <Txt kind="caption" tone="soft" style={s.center}>{`تظهر أول ${found.length} نتيجة من ${matches.length}. اكتبي اسم المنتج لتضييق القائمة.`}</Txt>}
                  </View>
                )}
        </Sheet>
      )}
    </View>
  );
}

export function ChallengeEditor({ page, existing, now, onSaved, onClose }: {
  page: ChallengesPage; existing: Challenge | null; now: number; onSaved: (challenge: Challenge) => void; onClose: () => void;
}) {
  const s = useStyles();
  const notify = useNotify();
  const toast = useToast();
  const [initial] = useState(() => (existing ? draftOf(existing) : newChallengeDraft(now, page.teams.find((t) => t.marketers > 0)?.id ?? page.teams[0]?.id ?? "", page.policies.max_days)));
  const [draft, setDraft] = useState(initial);
  const selectedTeam = page.teams.find((team) => team.id === draft.team_id);
  const [product, setProduct] = useState(existing?.product ?? null);
  // One id for this draft from the first save on: sending again after a lost reply is the same draft.
  const [id] = useState(() => existing?.id ?? randomUUID());
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState(false);
  const [failure, setFailure] = useState<Problem | null>(null);
  const [leaving, setLeaving] = useState(false);
  const running = useRef(false);
  const mounted = useRef(true);
  const close = useRef<(() => void) | null>(null);
  const saved = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  // The sheet leaves only once the write is no longer in flight.
  useEffect(() => { if (!busy && saved.current) close.current?.(); }, [busy]);

  const set = (patch: Partial<ChallengeDraft>) => { setDraft((d) => ({ ...d, ...patch })); setFailure(null); setLeaving(false); };
  const problem = challengeDraftProblem(draft, now, page.policies);
  const dirty = !same(draft, initial);
  // The first problem is written under its own field as well as above the button.
  const wrong = asked ? problemField(problem) : null;
  const errorAt = (field: FormField) => (wrong === field && problem ? problem : undefined);
  const money = draft.metric === "sales_value";
  const preview = !problem ? challengeGoalLine({ metric: draft.metric, target: Number(rawAmountText(draft.target)) || 0, product, min_qty: Number(draft.min_qty) || 1 }) : null;

  async function save() {
    if (running.current) return;
    setAsked(true);
    const latest = challengeDraftProblem(draft, Math.max(now, serverNow()), page.policies);
    if (latest) {
      if (!problem) setFailure({ message: latest, connection: false });
      notify(false);
      return;
    }
    running.current = true;
    setBusy(true);
    setFailure(null);
    try {
      const next = await saveChallenge(id, challengePayload(draft));
      if (!mounted.current) return;
      saved.current = true;
      notify(true);
      onSaved(next);
      toast.show({ title: "حُفظت المسودة", message: "لم يُحجز أي مبلغ. الحجز عند الإعلان فقط.", meaning: "done" });
    } catch (e) {
      if (!mounted.current) return;
      setFailure(problemOf(e));
      notify(false);
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  const footer = leaving ? (
    <>
      <Txt kind="small">لم تُحفظ تغييراتكِ بعد. هل تغلقين دون حفظها؟</Txt>
      <Button title="متابعة التعديل" onPress={() => setLeaving(false)} />
      <Button title="إغلاق دون حفظ" variant="ghost" small onPress={() => close.current?.()} />
    </>
  ) : (
    <>
      {/* When the problem is also written under its field, the field's line is the one alert (heard once). */}
      {asked && !!problem && <Banner tone="danger" animate={false} message={problem} announce={!wrong} />}
      {failure && (
        <Banner tone={failure.connection ? "warning" : "danger"} animate={false}
          message={failure.connection ? `${failure.message} بياناتكِ محفوظة هنا، وإعادة الحفظ لا تنشئ مسودة ثانية.` : failure.message} />
      )}
      <Button title={failure?.connection ? "إعادة حفظ المسودة" : "حفظ المسودة"} loading={busy} onPress={() => void save()} />
      <Txt kind="caption" tone="soft" style={s.center}>حفظ المسودة لا يحجز أي مبلغ من رصيدكِ.</Txt>
    </>
  );

  return (
    <Sheet title={existing ? "تعديل المسودة" : "تحدٍّ جديد لفريقكِ"} expanded busy={busy} onClose={onClose} closeRef={close} footer={footer}
      holdClose={() => { if (!dirty || saved.current) return false; setLeaving(true); return true; }}>
      <Field label="اسم التحدّي" placeholder="مثال: أربعون طلباً في أسبوعين" value={draft.title} onChangeText={(title) => set({ title })} maxLength={80} editable={!busy} error={errorAt("title")}
        hint="اسم قصير تراه المسوّقات في بطاقة التحدّي." />

      {selectedTeam ? (
        <DraftEligibility key={selectedTeam.id} team={selectedTeam} />
      ) : (
        <Banner tone="warning" animate={false} message={page.teams.length ? "اختاري فريقاً من فرقكِ الحالية." : "لا يوجد فريق على حسابكِ حالياً."} />
      )}
      {(page.teams.length > 1 || (!selectedTeam && page.teams.length === 1)) && (
        <>
          <SheetHeading>لأي فريق؟</SheetHeading>
          <TeamChoices label="فريق التحدّي" testID="challenge-team" value={draft.team_id} disabled={busy}
            teams={page.teams.map(team => ({ id: team.id, name: team.name,
              detail: team.marketers ? marketersCount(team.marketers) : "لا مسوّقات في الفريق بعد" }))}
            onChange={(team_id) => set({ team_id })} />
        </>
      )}

      <SheetHeading>ماذا يُحتسب؟</SheetHeading>
      <ChoiceCards label="ما يُحتسب في التحدّي" value={draft.metric} options={METRIC_CHOICES.map((m) => ({ key: m.key, title: m.title, detail: m.detail, disabled: busy }))}
        onChange={(metric) => set({ metric, ...(needsProduct(metric) ? {} : { product_id: "" }) })} />
      {needsProduct(draft.metric) && (
        <ProductField product={draft.product_id ? product ?? { id: draft.product_id, name: "" } : null} disabled={busy} error={errorAt("product")}
          onPick={(p) => { setProduct(p); set({ product_id: p.id }); }} />
      )}
      {draft.metric === "product_orders" && (
        <NumberField label="أقل كمية من المنتج في الطلب" raw={draft.min_qty} onRaw={(min_qty) => set({ min_qty })} editable={!busy} error={errorAt("min_qty")}
          hint="الطلب يُحتسب مرة واحدة مهما زادت القطع فيه." />
      )}
      <NumberField label={money ? "هدف الفريق بالليرة السورية" : draft.metric === "product_units" ? "هدف الفريق بعدد القطع" : "هدف الفريق بعدد الطلبات"}
        raw={draft.target} onRaw={(target) => set({ target })} suffix={money ? "ل.س" : undefined} editable={!busy} error={errorAt("target")}
        hint="يُحتسب ما سُلِّم فعلاً فقط، ولكل المنضمات معاً." />
      {!!preview && <Txt kind="small" tone="brand" style={s.bold}>{`الهدف كما ستقرؤه المسوّقات: ${preview}`}</Txt>}

      <SheetHeading>الجائزة</SheetHeading>
      <NumberField label="الجائزة بالليرة السورية" raw={draft.prize} onRaw={(prize) => set({ prize })} suffix="ل.س" editable={!busy} error={errorAt("prize")}
        hint={page.policies.max_prize != null ? `تدفعينها من رصيدكِ. أعلى جائزة مسموحة ${formatMoney(Math.min(page.policies.max_prize, 1_000_000_000))}.` : "تدفعينها من رصيدكِ، وتُحجز كاملة عند الإعلان."} />

      <ChallengeScheduleFields draft={draft} maxDays={page.policies.max_days} now={now} disabled={busy} onChange={set} />
      <Txt kind="caption" tone="soft">عند بلوغ الهدف نراجع الطلبات ثم نوزّع الجائزة في دورة المعالجة التالية. إذا انتهت المدة دون بلوغه، تعود الجائزة إلى رصيدكِ.</Txt>
    </Sheet>
  );
}

const useStyles = themedStyles((c, corners) => StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  figures: { fontVariant: ["tabular-nums"] },
  center: { textAlign: "center" },
  pressed: { opacity: 0.65 },
  group: { gap: space.xs },
  fieldError: { borderColor: c.danger },
  field: { ...rtlRow, gap: space.sm, padding: space.md, minHeight: touch + space.sm, borderWidth: 1, borderColor: c.fieldLine, borderRadius: corners.md, borderCurve: "continuous", backgroundColor: c.surface },
  rows: { gap: space.sm },
  product: { ...rtlRow, gap: space.md, minHeight: touch + 8, paddingVertical: space.sm, paddingHorizontal: space.md, borderRadius: corners.md, borderCurve: "continuous", borderWidth: 1, borderColor: c.line, backgroundColor: c.surface },
  productOn: { borderColor: c.brand, backgroundColor: c.brandSoft },
}));
