import React, { useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, FlatList, Keyboard, Platform, View, useWindowDimensions } from "react-native";
import Animated, { FadeIn, ReduceMotion } from "react-native-reanimated";
import { Lightbulb, ArrowRight, Eye, EyeOff, Moon, Sun, X, LayoutGrid, List } from "lucide-react-native";
import { Banner, Button, Card, Chip, Field, Skeleton, Txt } from "../../design/kit";
import { ThemeProvider, useAppearance, usePalette } from "../../design/Theme";
import type { SavedProfits } from "../account";
import { rpc } from "../api";
import { LiveBrandMark } from "../BrandLogo";
import type { Catalog } from "../model";
import { useWebBack } from "../web/history";
import { vault } from "../vault";
import { categoryRow } from "./productsHome";
import { fold } from "./catalogue";
import { IconButton, rtlRow } from "./controls";
import { decimal, saleUnits, type Mode, type Template } from "./personalPricePlan";
import { readTemplate, type Method, type LocalPlan } from "./galleryPlans";
import { PersonalAudit } from "./PricingReview";
import { methods } from "./PricingControls";
import { AdviceProvider, usePriceCheck } from "./PriceAdvice";
import { Assistant, Methods, PlanCards, Tiers } from "./GuidedChoice";
import { Editor } from "./GuidedEditor";
import { ProductResult, Range, Summary } from "./GuidedProducts";
import { Hint, Piece, Rounding, bold, between, row, stack } from "./GuideKit";
import {
  batchSize,
  buildLine,
  decode,
  draftOf,
  eligible,
  filterScope,
  impact,
  matches,
  payload,
  recent,
  ruleSet,
  resolveProposal,
  type ReviewProposal,
  samples,
  savedMap,
  scopeFor,
  toggle,
  validate,
  type Draft,
  type Group,
  type Line,
  type Operation,
  type Params,
  type Picked,
  type Snapshot,
  type Target,
} from "./guidedPricing";

type Props = {
  proposal?:ReviewProposal;
  mode: Mode;
  catalog: Catalog;
  category: string;
  owner: string;
  supervisor: boolean;
  offline: boolean;
  refreshCatalog: () => void;
  onTeam?: () => void;
  onSaved: (saved: SavedProfits) => void;
  onClose: () => void;
};
type Screen =
  | "methods"
  | "assist"
  | "plans"
  | "editor"
  | "preview"
  | "review"
  | "pins"
  | "saved"
  | "direct"
  | "success"
  | "undo"
  | "audit"
  | "recent"
  | "delete";
type Entry = LocalPlan | Template;
const read = () => rpc<Snapshot>("seller_pricing_workspace").then(decode);
const tips: Partial<Record<Screen, string>> = {
  methods: "اختاري الطريقة اللي بتحبّي تحسبي فيها ربحكِ.",
  plans: "جرّبي الخطط وشوفي الفرق على نفس المنتج. فيكِ تخصّصي الشرائح من هون.",
  preview: "اختاري المنتجات اللي بدك تسعّريها. البحث بيغيّر العرض بس.",
  review: "راجعي ربحكِ قبل الحفظ. اضغطي على أي نتيجة لتشوفي منتجاتها.",
  saved: "حفظ السعر بيعتمد الربح. التثبيت بيحميه لما تغيّري أسعار المجموعة.",
  success: "فيكِ تتراجعي عن آخر دفعة مرة واحدة خلال 10 دقائق.",
};
function useBack(active: boolean, back: () => void) {
  useWebBack(active && Platform.OS === "web", back);
  useEffect(() => {
    if (!active || Platform.OS === "web") return;
    const h = BackHandler.addEventListener("hardwareBackPress", () => {
      back();
      return true;
    });
    return () => h.remove();
  }, [active, back]);
}
export default function PersonalPricingSheet(props: Props) {
  const appearance = useAppearance();
  const [theme, setTheme] = useState(appearance.theme);
  const [retry, reload] = useState(0),
    [d, ready] = useState<Snapshot>(),
    [failed, fail] = useState(false);
  const { offline, catalog } = props;
  useBack(!d, props.onClose);
  useEffect(() => {
    if (offline || d) return;
    let live = true;
    void read()
      .then((v) => {
        if (live) ready(v);
      })
      .catch(() => {
        if (live) fail(true);
      });
    return () => {
      live = false;
    };
  }, [retry, offline, d]);
  const priced = useMemo(() => ({ ...catalog, price_guidance: d?.guidance }), [catalog, d]);
  if (!d)
    return (
      <View style={{ padding: 15, gap: 12 }}>
        <Button title="العودة للمعرض" variant="ghost" onPress={props.onClose} />
        {failed || offline ? (
          <>
            <Banner message={offline ? "اتصلي بالإنترنت لتحديث الأسعار." : "تعذّر فتح التسعير. ما تغيّرت أسعاركِ."} />
            <Button
              title="إعادة المحاولة"
              disabled={offline}
              onPress={() => {
                fail(false);
                reload((v) => v + 1);
              }}
            />
          </>
        ) : (
          <>
            <Txt>عم نجهّز خططكِ…</Txt>
            <Skeleton />
            <Skeleton />
          </>
        )}
      </View>
    );
  return (
    <ThemeProvider value={{ ...appearance, theme }}>
      <AdviceProvider catalog={priced}>
        <Gallery
          {...props}
          d={d}
          ready={ready}
          night={theme === "night"}
          toggleNight={() =>
            setTheme(theme === "night" ? (appearance.theme === "night" ? "nature" : appearance.theme) : "night")
          }
        />
      </AdviceProvider>
    </ThemeProvider>
  );
}
function Gallery({
  proposal,
  mode,
  catalog,
  category,
  owner,
  supervisor,
  onTeam,
  onClose,
  onSaved,
  offline,
  night,
  toggleNight,
  d,
  ready,
  refreshCatalog,
}: Props & { d: Snapshot; ready: (d: Snapshot) => void; night: boolean; toggleNight: () => void }) {
  const c = usePalette(),
    size = useWindowDimensions(),
    key = "personal-prices." + owner;
  const last = recent(d),
    fresh = mode === "last" || mode === "new",
    resume = mode === "last" && last;
  const [suggestion]=useState(()=>mode==="help"&&proposal?resolveProposal(proposal,d,saleUnits(catalog.products)):undefined);
  const [nav, route] = useState<Screen[]>(() => suggestion?["methods","plans","preview"]:[
    mode === "audit" || mode === "saved"
      ? mode
      : resume
        ? resume.changed
          ? "recent"
          : "preview"
        : mode === "help" || fresh
          ? "methods"
          : "direct",
  ]);
  const screen = nav[nav.length - 1];
  const [busy, wait] = useState(false),
    lock = useRef(false),
    [error, warn] = useState(""),
    [group, choose] = useState<Group>();
  const [entries, list] = useState<Entry[]>(),
    [removing, remove] = useState<Picked>();
  const [tipsOff, hide] = useState(false),
    [hidden, mask] = useState(false),
    [grid, layout] = useState(false);
  const [filterOpen, expandFilters] = useState(false);
  const [reverse, setReverse] = useState({ text: "", sell: false });
  const [goal, setGoal] = useState(-1),
    [targets, update] = useState<Target[]>([]);
  const [example, focus] = useState<string>(),
    [draft, edit] = useState<Draft>(),
    [original, base] = useState<Picked>();
  const [draftMethod, editKind] = useState<Method>();
  const [scope, setScope] = useState(() => ({
    ...scopeFor(fresh ? "" : category),
    ...(suggestion?{kind:"items" as const,ids:suggestion.ids}:fresh ? { kind: "new" as const } : {}),
  }));
  const [saved, setSaved] = useState(new Set<string>()),
    [tab, setTab] = useState(0),
    [filter, cat] = useState("");
  const [searchCat, selectCat] = useState("");
  const [queries, find] = useState<Partial<Record<Screen, string>>>({}),
    query = queries[screen] ?? "";
  const [only, isolate] = useState(false),
    [permission, permit] = useState(new Set<string>());
  const [count, done] = useState(0),
    [undone, reverted] = useState(false),
    [remaining, left] = useState(0);
  const [value, input] = useState(""),
    [kind, unit] = useState<"sale" | "amount" | "percent">(
      mode === "uniform" ? "sale" : mode === "quick" ? "percent" : "amount",
    );
  const [picks, pick] = useState<Partial<Record<Method, Picked>>>({});
  const [options, set] = useState<Omit<Params, "policy" | "direct">>(() => ({
    choice: suggestion?suggestion.choice:resume ? resume.choice : { plan: d.book.percent[1], method: "percent", slot: 1 },
    step: suggestion?suggestion.step:resume ? resume.old.rounding : 0,
    op: "plan",
    allow: new Set(),
    avoidLoss: suggestion?.noLoss??false,
    decision: "keep",
  }));
  const patch = (v: Partial<typeof options>) => {
    choose(undefined);
    set((prev) => ({ ...prev, ...v }));
  };
  const { choice, step, op, allow } = options;
  const direct = op === "direct",
    pricing = op === "plan" || direct;
  const policy = useMemo(() => ruleSet(d, catalog.products), [d, catalog.products]);
  const a = useMemo<Params>(
    () => ({ ...options, policy, direct: { kind, value: decimal(value) } }),
    [options, policy, kind, value],
  );
  const units = useMemo(() => saleUnits(catalog.products), [catalog.products]);
  const pool = useMemo(() => units.filter(eligible), [units]);
  const sample = useMemo(() => samples(pool, { method: "percent", plan: d.book.percent[1] }), [pool, d.book]);
  const ctx = {
    pool,
    sample,
    p: pool.find((v) => v.id === example) ?? sample[1] ?? sample[0],
    change: (p: { id: string }) => {
      focus(p.id);
      setReverse((v) => ({ ...v, text: "" }));
    },
  };
  const categories = useMemo(() => categoryRow(catalog).items, [catalog]);
  const scoped = useMemo(() => filterScope(units, d, scope), [units, d, scope]);
  const showing = screen === "preview" || screen === "review" || screen === "pins";
  const result = useMemo(() => impact(showing ? scoped : [], d, a), [showing, scoped, d, a]);
  const { apply, frozen } = result;
  const n = Math.min(batchSize, apply.length);
  const stored = useMemo(() => savedMap(d), [d]);
  const saving = screen === "saved",
    pinning = screen === "pins",
    selecting = screen === "preview" && scope.kind === "items";
  const ids = saving ? saved : pinning ? permission : scope.ids;
  const changeIds = (v: Set<string>) => (saving ? setSaved(v) : pinning ? permit(v) : setScope({ ...scope, ids: v }));
  const visible = useMemo(() => {
    const term = fold(query),
      categoryFilter = saving ? filter : searchCat;
    if (screen === "review") return group ? result.rows.filter((r) => r.group === group) : apply;
    if (pinning) return frozen.filter((r) => matches(r.p, term));
    if (saving || (selecting && !only)) {
      return units
        .filter(
          (p) =>
            (!categoryFilter || p.category_id === categoryFilter) &&
            matches(p, term) &&
            (!saving || (d.prefs[p.id] && (!tab || d.prefs[p.id][1] === (tab === 1)))),
        )
        .map((p) => buildLine(p, d, saving ? { ...a, op: "pin" } : a));
    }
    return result.rows.filter((r) => matches(r.p, term));
  }, [
    screen,
    group,
    result,
    apply,
    pinning,
    frozen,
    saving,
    selecting,
    only,
    units,
    filter,
    searchCat,
    tab,
    d,
    a,
    query,
  ]);
  const allSelected = visible.length > 0 && visible.every((r) => ids.has(r.p.id));
  const heights = useRef<Partial<Record<Screen, number>>>({}),
    listRef = useRef<FlatList<Line>>(null),
    restore = useRef(0);
  const jump = (next: Screen[]) => {
    expandFilters(false);
    Keyboard.dismiss();
    warn("");
    choose(undefined);
    restore.current = heights.current[next[next.length - 1]] ?? 0;
    route(next);
  };
  const go = (s: Screen) => jump([...nav, s]);
  const back = () => {
    if (!lock.current) {
      if (hidden) mask(false);
      else if (nav.length === 1) onClose();
      else jump(nav.slice(0, -1));
    }
  };
  useBack(screen !== "audit", back);
  const check = usePriceCheck(screen + String(d.book.revision) + String(hidden), hidden);
  useEffect(() => {
    let active = true;
    void vault
      .get<Entry[]>(key)
      .then((items) => {
        if (active) list(Array.isArray(items) ? items : []);
      })
      .catch(() => {
        if (active) warn("تعذّر فتح الخطط المحفوظة على جهازكِ.");
      });
    void vault
      .get<boolean>(key + ".tips")
      .then((v) => {
        if (active && v) hide(true);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [key]);
  const templates = useMemo(() => entries?.map((e) => ({ source: e, v: readTemplate(e) })) ?? [], [entries]);
  const personal = templates.map((e) => e.v).filter((v): v is LocalPlan => !!v && v.method === choice.method);
  const select = (v: Picked) => {
    pick((old) => ({ ...old, [v.method]: v }));
    patch({ choice: v, op: "plan", allow: new Set() });
  };
  function customize(v: Picked, create = false) {
    select(v);
    if (!draft || (!create && original?.plan !== v.plan) || (create && original) || draftMethod !== v.method) {
      base(create ? undefined : v);
      editKind(v.method);
      edit(
        create
          ? { name: "", limits: ["1000"], values: ["", ""] }
          : { ...draftOf(v.plan), name: (v.slot == null ? v.plan.name : "خطتي · " + v.plan.name).slice(0, 40) },
      );
    }
    go("editor");
  }
  async function persist(next: Entry[]) {
    if (!entries || lock.current) return false;
    lock.current = true;
    wait(true);
    try {
      await vault.set(key, next);
      list(next);
      return true;
    } catch {
      warn("ما تمّ حفظ الخطة. جرّبي مرة تانية.");
      return false;
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  async function previewDraft(save: boolean) {
    if (!draft) return;
    const { plan, error } = validate(draft);
    if (error) return warn(error);
    const v = { method: choice.method, plan };
    if (save) {
      if (!entries) return warn("تعذّر قراءة الخطط القديمة. فيكِ تستخدميها لهالمرة.");
      const index = templates.findIndex(({ v }) => !!original && v?.plan === original.plan);
      if (entries.some((item, i) => i !== index && item.name === plan.name))
        return warn("الاسم مستخدم. اختاري اسم تاني.");
      const next = entries.slice();
      next[index < 0 ? next.length : index] = { ...v, name: plan.name };
      if (!(await persist(next))) return;
    }
    select(v);
    base(v);
    go("preview");
  }
  const reset = (op: Operation) => patch({ op, allow: new Set(), decision: "keep", avoidLoss: false });
  function fromSaved(op: Operation, ids = saved) {
    reset(op);
    setScope({ ...scope, kind: "items", ids });
    isolate(true);
    if (op === "direct") {
      input("");
      unit("amount");
    }
    go(op === "plan" ? "methods" : op === "direct" ? "direct" : "review");
  }
  // Never carry review consent across a catalogue refresh.
  const [reviewed, remember] = useState(catalog.products);
  if (reviewed !== catalog.products) {
    remember(catalog.products);
    if ((screen === "review" || screen === "pins") && !busy) {
      patch({ allow: new Set() });
      route([pricing ? "preview" : "saved"]);
      warn("تغيّرت بيانات المعرض. راجعي التعديلات من جديد.");
    }
  }
  const [expiredTicket, expire] = useState<string>();
  const expired = !!d.undo && expiredTicket === d.undo.ticket;
  useEffect(() => {
    const ticket = d.undo?.ticket;
    if (!ticket || !d.undo) return;
    const timer = setTimeout(() => expire(ticket), d.undo.seconds * 1000);
    return () => clearTimeout(timer);
  }, [d]);
  async function commit(undo = false) {
    if (offline || lock.current || (!undo && !n)) return;
    lock.current = true;
    wait(true);
    warn("");
    try {
      const p = undo ? { op: "undo", ticket: d.undo?.ticket } : payload(d, a, apply.slice(0, n));
      const next = await rpc<Snapshot & { count: number }>("seller_commit_pricing", { p });
      ready(decode(next));
      onSaved(savedMap(next));
      done(next.count);
      reverted(undo);
      if (!undo) {
        const ids = new Set(apply.slice(n).map((v) => v.p.id));
        left(ids.size);
        setScope({ ...scope, kind: "items", ids });
        isolate(true);
        patch({ allow: new Set([...allow].filter((id) => ids.has(id))) });
      }
      jump(["success"]);
    } catch {
      try {
        const current = await read();
        ready(current);
        onSaved(savedMap(current));
        if (choice.slot != null)
          patch({ choice: { ...choice, plan: current.book[choice.method][choice.slot] }, allow: new Set() });
        else patch({ allow: new Set() });
        refreshCatalog();
        jump([undo || !pricing ? "saved" : "preview"]);
        warn("تعذّر تأكيد الحفظ. حدّثنا البيانات، راجعي الأسعار والتثبيت قبل المحاولة من جديد.");
      } catch {
        warn("تعذّر التحقق من النتيجة. افتحي المعرض من جديد بعد الاتصال.");
      }
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  const assist = ["methods", "assist"].includes(screen)
    ? 1
    : ["plans", "editor", "recent"].includes(screen)
      ? 2
      : showing && !direct && pricing
        ? 3
        : 0;
  const action = ["pin", "free", "remove"].includes(op)
    ? { pin: "تثبيت أرباح", free: "فك تثبيت", remove: "إزالة أرباح" }[op as "pin" | "free" | "remove"]
    : "تسعير";
  const title =
    (
      {
        saved: "الأرباح المحفوظة",
        review: "المراجعة",
        pins: "الأرباح المثبّتة",
        success: "نتيجة الحفظ",
        undo: "التراجع",
        direct: mode === "uniform" ? "سعر موحّد" : mode === "quick" ? "تسعير سريع" : "تسعير يدوي",
      } as Partial<Record<Screen, string>>
    )[screen] ?? "ساعدني";
  const columns = grid && showing && size.width >= 370 ? 2 : 1;
  const lastButton = d.undo && !expired && (
    <Button
      testID="last-undo"
      title={"تراجع عن آخر دفعة · " + d.undo.count}
      variant="secondary"
      onPress={() => go("undo")}
    />
  );
  function openRecent() {
    if (!last) return;
    select(last.choice);
    patch({ step: last.old.rounding });
    go(last.changed ? "recent" : "preview");
  }
  function toggleTips() {
    hide(!tipsOff);
    void vault.set(key + ".tips", !tipsOff).catch(() => {});
  }
  const header = (
    <View style={[stack, { paddingBottom: 12 }]}>
      {supervisor && (screen === "methods" || screen === "preview") && (
        <Txt kind="small" tone="soft">
          هالأسعار لزبائنكِ الشخصيين. تسعير المسوّقات من «فريقي».
        </Txt>
      )}
      {tips[screen] && !tipsOff && !(screen === "success" && undone) && (
        <View style={[rtlRow, { backgroundColor: c.goldSoft, borderRadius: 16, paddingHorizontal: 9, gap: 6 }]}>
          <Lightbulb size={19} color={c.goldInk} aria-hidden />
          <Txt kind="small" style={{ flex: 1, paddingVertical: 7 }} tone="gold">
            {tips[screen]}
          </Txt>
          <Button small variant="ghost" title="تخطّي" onPress={toggleTips} />
        </View>
      )}
      {screen === "methods" && (
        <>
          {fresh && <Txt tone="brand">للمنتجات غير المسعّرة فقط · {scoped.length}</Txt>}
          {mode === "last" && !last && <Txt>بعد أول تطبيق بتلاقي آخر خطة هون. اختاري خطتكِ الأولى.</Txt>}
          {last && (
            <Card>
              <Txt style={bold}>
                آخر خطة · {last.old.plan.name} · {methods[last.old.method]}
              </Txt>
              <View style={row}>
                <Button small title={last.changed ? "عرض التغييرات" : "استخدامها مجدداً"} onPress={openRecent} />
                <Button
                  small
                  variant="secondary"
                  title="تعديل"
                  onPress={() => {
                    patch({ step: last.old.rounding });
                    customize({ ...last.old, slot: null });
                  }}
                />
              </View>
            </Card>
          )}
          <Methods
            choose={(method) => {
              select(picks[method] ?? { method, plan: d.book[method][1], slot: 1 });
              go("plans");
            }}
            assist={() => go("assist")}
          />
          {lastButton}
        </>
      )}
      {screen === "recent" && last && (
        <>
          <Txt kind="heading">تغيّرت إعدادات الخطة بعد آخر تطبيق</Txt>
          <Card>
            <Txt>السابقة · {last.old.plan.name}</Txt>
            <Tiers choice={last.old} />
          </Card>
          <Card>
            <Txt>الحالية · {last.choice.plan.name}</Txt>
            <Tiers choice={last.choice} />
          </Card>
          <Button title="اختيار خطة أخرى" variant="secondary" onPress={() => go("methods")} />
        </>
      )}
      {screen === "assist" && (
        <Assistant
          book={d.book}
          ctx={ctx}
          step={step}
          accept={(v) => {
            select(v);
            go("plans");
          }}
          custom={customize}
          reverse={reverse}
          setReverse={setReverse}
          goal={goal}
          setGoal={(i) => {
            if (i < 0) return back();
            setGoal(i);
            requestAnimationFrame(() => listRef.current?.scrollToOffset({ offset: 270, animated: false }));
          }}
          targets={targets}
          update={update}
        />
      )}
      {screen === "plans" && (
        <PlanCards
          book={d.book}
          ctx={ctx}
          choice={choice}
          choose={select}
          step={step}
          custom={customize}
          personal={personal}
          remove={(v) => {
            remove(v);
            go("delete");
          }}
          preview={() => go("preview")}
        />
      )}
      {screen === "delete" && removing && (
        <>
          <Txt>حذف خطة «{removing.plan.name}» من الجهاز؟ الأسعار الحالية رح تضلّ مثل ما هي.</Txt>
          <Button
            title="تأكيد حذف الخطة"
            onPress={async () => {
              if (
                entries &&
                (await persist(templates.filter(({ v }) => v?.plan !== removing.plan).map((t) => t.source)))
              )
                back();
            }}
          />
        </>
      )}
      {screen === "editor" && draft && (
        <Editor draft={draft} edit={edit} items={scoped} d={d} a={a} save={() => void previewDraft(true)} />
      )}
      {screen === "direct" && (
        <>
          <Txt kind="heading">{mode === "uniform" ? "بكم بدك تبيعي كل قطعة؟" : "شو بدكِ تحدّدي؟"}</Txt>
          {mode !== "uniform" && (
            <View style={row}>
              {(["amount", mode === "quick" ? "percent" : "sale"] as const).map((v) => (
                <Chip
                  key={v}
                  title={v === "amount" ? "مبلغ الربح" : v === "percent" ? "نسبة الربح" : "سعر الزبون"}
                  radio
                  active={kind === v}
                  onPress={() => {
                    unit(v);
                    input("");
                  }}
                />
              ))}
            </View>
          )}
          {scope.kind === "items" && scoped.length === 1 && <Piece p={scoped[0]} />}
          <Field
            label={kind === "amount" ? "ربح القطعة" : kind === "sale" ? "سعر الزبون" : "نسبة الربح"}
            value={value}
            testID="direct-price"
            keyboardType="decimal-pad"
            onChangeText={input}
            suffix={kind === "percent" ? "٪" : "ل.س"}
            error={value && !Number.isFinite(decimal(value)) ? "اكتبي قيمة موجبة أو صفراً" : undefined}
          />
          <Txt tone="soft">
            {kind === "percent" ? "إذا تعدّى الربح السقف منوقف عنده." : "منستثني أي سعر أقل من سعر الشركة أو فوق السقف."}{" "}
            راجعي القطع بالخطوة التالية.
          </Txt>
        </>
      )}
      {proposal&&!suggestion&&screen==="methods"&&<Banner message="تغيّرت الخطة أو الخيارات. اختاري خطة من النسخة الحالية."/>}
      {screen === "preview" && (
        <>
          {!!suggestion&&<Txt tone="brand">معاينة بالأسعار الحالية · راجعي الخيارات قبل الحفظ</Txt>}
          <View style={between}>
            <Txt style={bold}>
              {direct
                ? "تسعير مباشر · " + value + (kind === "percent" ? "٪" : " ل.س")
                : choice.plan.name + " · " + methods[choice.method]}
            </Txt>
            <Button
              testID="edit-choice"
              title={direct ? "تعديل السعر" : "تعديل الخطة"}
              small
              variant="secondary"
              onPress={() =>
                nav[nav.length - 2] === (direct ? "direct" : "plans") ? back() : direct ? go("direct") : go("plans")
              }
            />
          </View>
          {!direct && <Rounding step={step} set={(step) => patch({ step, allow: new Set() })} />}
          {fresh ? (
            <Txt style={bold}>غير المسعّرة فقط · {scoped.length}</Txt>
          ) : (
            <Range
              s={scope}
              categories={categories}
              set={(s) => {
                isolate(false);
                selectCat("");
                setScope(s);
              }}
            />
          )}
          {!!result.counts.locked && (
            <Txt tone="gold">
              {result.counts.locked === scoped.length ? "جميع المنتجات مثبّتة." : "مثبّتة · " + result.counts.locked} فيكِ
              تشوفي المقترح وتعدّلي المثبّتة لهالمرّة بالمراجعة.
            </Txt>
          )}
        </>
      )}
      {saving && (
        <>
          {lastButton}
          <View style={row}>
            {["الكل", "المثبّتة", "غير المثبّتة"].map((v, i) => (
              <Chip key={i} title={v} radio active={i === tab} onPress={() => setTab(i)} />
            ))}
          </View>
          <View style={row}>
            {(["direct", "plan", "pin", "free", "remove"] as const).map((v, i) => (
              <Button
                key={v}
                small
                testID={"saved-" + v}
                variant={i ? "secondary" : "primary"}
                disabled={!saved.size}
                title={["تعديل الربح أو البيع", "تطبيق خطة", "تثبيت", "فكّ التثبيت", "إزالة الربح"][i]}
                onPress={() => fromSaved(v)}
              />
            ))}
          </View>
        </>
      )}
      {screen === "review" && (
        <Summary
          result={result}
          a={a}
          patch={patch}
          group={group}
          choose={choose}
          frozen={() => {
            permit(new Set(frozen.map((r) => r.p.id).filter((id) => allow.has(id))));
            go("pins");
          }}
        />
      )}
      {pinning && <Hint>حدّدي الأرباح اللي بدكِ تغيّريها لهالمرّة. رح تضل مثبّتة بالقيمة الجديدة.</Hint>}
      {(saving || (selecting && !only)) && (
        <Button
          small
          testID="pricing-filter"
          variant="secondary"
          title={
            (filterOpen ? "إخفاء التصنيفات" : "تصفية حسب التصنيف") +
            " · " +
            (categories.find((item) => item.id === (saving ? filter : searchCat))?.name ?? "الكل")
          }
          onPress={() => expandFilters(!filterOpen)}
        />
      )}
      {filterOpen && (saving || (selecting && !only)) && (
        <View style={row}>
          {[{ id: "", name: "الكل" }, ...categories].map((v) => (
            <Chip
              key={v.id}
              testID={"filter-" + v.id}
              title={v.name}
              radio
              active={(saving ? filter : searchCat) === v.id}
              onPress={() => {
                if (saving) cat(v.id);
                else selectCat(v.id);
                expandFilters(false);
              }}
            />
          ))}
        </View>
      )}
      {(saving || screen === "preview" || pinning) && (
        <>
          <Field label="بحث باسم المنتج" value={query} onChangeText={(v) => find((old) => ({ ...old, [screen]: v }))} />
          {(saving || selecting || pinning) && (
            <View style={row}>
              <Button
                testID="select-results"
                small
                variant="secondary"
                title={(allSelected ? "إلغاء تحديد النتائج" : "تحديد كل النتائج") + " · " + visible.length}
                disabled={!visible.length}
                onPress={() => {
                  const next = new Set(ids);
                  for (const { p } of visible)
                    if (allSelected) next.delete(p.id);
                    else next.add(p.id);
                  changeIds(next);
                }}
              />
              {!!ids.size && (
                <Button
                  small
                  title={"مسح التحديد · " + ids.size}
                  variant="ghost"
                  onPress={() => changeIds(new Set())}
                />
              )}
              {selecting && (
                <Button
                  small
                  title={only ? "عرض الكل" : "إظهار المحدّد"}
                  onPress={() => {
                    isolate(!only);
                    find({ ...queries, preview: "" });
                  }}
                />
              )}
            </View>
          )}
          <Txt kind="small" tone="soft">
            الظاهر {visible.length} · {saving || pinning ? "المحدّد " + ids.size : "نطاق التسعير " + scoped.length}
          </Txt>
          {!visible.length && <Txt>ما في منتجات مطابقة. راجعي البحث والتحديد.</Txt>}
        </>
      )}
      {screen === "success" && (
        <>
          <Txt kind="title" tone="success">
            {undone ? "استرجعنا الحالة السابقة" : "تمّ " + action} · {count} منتج
          </Txt>
          {!!remaining && <Button title={"مراجعة المتبقي · " + remaining} onPress={() => go("review")} />}
          {lastButton}
        </>
      )}
      {screen === "undo" && (
        <Txt>
          {expired
            ? "انتهت مهلة التراجع."
            : "استرجاع الأرباح وحالة التثبيت السابقة لآخر دفعة فقط؟ أي تعديل أحدث يمنع التراجع."}
        </Txt>
      )}
    </View>
  );
  const foot =
    screen === "preview" ? (
      <Button
        testID="personal-review"
        title={
          scoped.length
            ? apply.length
              ? (direct ? "مراجعة الأسعار" : suggestion ? "مراجعة التغييرات" : "تطبيق الخطة") + " · " + apply.length
              : frozen.length
                ? "مراجعة الأرباح المثبّتة"
                : "عرض أسباب الاستثناء"
            : "اختاري المنتجات"
        }
        disabled={!scoped.length}
        onPress={() => go("review")}
      />
    ) : screen === "review" ? (
      group ? (
        <Button title="العودة للمراجعة" onPress={() => choose(undefined)} />
      ) : n ? (
        <Button
          testID="personal-save"
          title={"تأكيد " + action + " " + n + " منتجاً"}
          disabled={busy || offline}
          onPress={() =>
            check.check(
              options.decision === "keep" ? apply.slice(0, n).map((r) => r.advice ?? null) : [],
              () => void commit(),
            )
          }
        />
      ) : pricing && frozen.length ? (
        <Button
          title="اختيار المثبّتة للتعديل"
          onPress={() => {
            permit(new Set(frozen.map((r) => r.p.id).filter((id) => allow.has(id))));
            go("pins");
          }}
        />
      ) : (
        <Button title="رجوع للتعديل" onPress={back} />
      )
    ) : screen === "pins" ? (
      <Button
        testID="permit-pins"
        title={permission.size ? "السماح لهالمرة · " + permission.size : "إبقاء الكل مثبّتاً"}
        onPress={() => {
          patch({ allow: permission });
          back();
        }}
      />
    ) : screen === "success" ? (
      <Button title="العودة للمعرض" onPress={onClose} />
    ) : screen === "undo" ? (
      <Button
        title={"تأكيد التراجع · " + d.undo?.count}
        disabled={busy || expired || offline || !d.undo}
        onPress={() => void commit(true)}
      />
    ) : screen === "editor" ? (
      <Button
        title="معاينة لمرة واحدة"
        testID="apply-draft"
        disabled={busy || !draft || !!validate(draft).error}
        onPress={() => void previewDraft(false)}
      />
    ) : screen === "plans" || screen === "direct" || screen === "recent" ? (
      <Button
        title="معاينة الأسعار"
        testID="preview-prices"
        disabled={screen === "direct" && !Number.isFinite(decimal(value))}
        onPress={() => {
          if (screen === "direct") {
            reset("direct");
            if (mode === "manual" && scope.kind !== "items") setScope({ ...scope, kind: "items" });
          }
          go("preview");
        }}
      />
    ) : saving && saved.size ? (
      <Button
        title={"خيارات تعديل المحدّد · " + saved.size}
        onPress={() => listRef.current?.scrollToOffset({ offset: 0, animated: false })}
      />
    ) : null;
  if (screen === "audit")
    return (
      <PersonalAudit
        stored={stored}
        units={units}
        onClose={back}
        pick={(ids) => fromSaved("plan", ids)}
        onTeam={onTeam}
      />
    );
  return (
    <View style={{ flex: 1, backgroundColor: c.ivory }}>
      <View style={{ width: "100%", maxWidth: 760, alignSelf: "center", flex: 1 }}>
        <View style={{ backgroundColor: c.surface, paddingHorizontal: 8, paddingBottom: 6 }}>
          <View style={rtlRow}>
            <IconButton icon={ArrowRight} label="رجوع" disabled={busy} onPress={back} />
            {size.width >= 360 && <LiveBrandMark size={26} animated={false} />}
            <Txt style={[bold, { flex: 1, marginHorizontal: 6 }]}>{title}</Txt>
            {tipsOff && !!tips[screen] && <IconButton icon={Lightbulb} label="إظهار التلميحات" onPress={toggleTips} />}
            {showing && size.width >= (tipsOff ? 430 : 370) && (
              <IconButton icon={grid ? List : LayoutGrid} label="تغيير العرض" onPress={() => layout(!grid)} />
            )}
            <IconButton
              icon={hidden ? Eye : EyeOff}
              label={hidden ? "إظهار الأسعار" : "إخفاء الأسعار"}
              onPress={() => mask(!hidden)}
            />
            <IconButton
              icon={night ? Sun : Moon}
              label={night ? "الوضع النهاري" : "الوضع الليلي"}
              onPress={toggleNight}
            />
            {nav.length > 1 && <IconButton icon={X} label="إغلاق التسعير" disabled={busy} onPress={onClose} />}
          </View>
          {!!assist && (
            <View style={[rtlRow, { gap: 6, paddingHorizontal: 6 }]}>
              {["طريقة الربح", "الخطة", "المعاينة"].map((v, i) => (
                <View key={i} style={{ flex: 1, gap: 3 }}>
                  <View style={{ height: 4, borderRadius: 4, backgroundColor: i < assist ? c.brand : c.line }} />
                  <Txt
                    kind="caption"
                    tone={i + 1 === assist ? "brand" : "soft"}
                    style={i + 1 === assist ? bold : undefined}
                  >
                    {i + 1} · {v}
                  </Txt>
                </View>
              ))}
            </View>
          )}
        </View>
        {hidden ? (
          <Button title="الأسعار مخفيّة · إظهار" onPress={() => mask(false)} />
        ) : (
          <>
            <Animated.View
              pointerEvents={busy ? "none" : "auto"}
              key={screen + columns}
              entering={FadeIn.duration(160).reduceMotion(ReduceMotion.System)}
              style={{ flex: 1 }}
            >
              <FlatList
                ref={listRef}
                style={{ flex: 1 }}
                data={visible}
                numColumns={columns}
                columnWrapperStyle={columns === 2 ? [rtlRow, { alignItems: "flex-start", gap: 8 }] : undefined}
                contentContainerStyle={{ padding: 14, paddingBottom: 36 }}
                keyboardShouldPersistTaps="handled"
                ListHeaderComponent={header}
                onScroll={(e) => {
                  heights.current[screen] = e.nativeEvent.contentOffset.y;
                }}
                scrollEventThrottle={120}
                onContentSizeChange={() => {
                  if (restore.current > 0) {
                    listRef.current?.scrollToOffset({ offset: restore.current, animated: false });
                    restore.current = 0;
                  }
                }}
                initialNumToRender={5}
                maxToRenderPerBatch={6}
                windowSize={5}
                keyExtractor={(item) => item.p.id}
                renderItem={({ item }) => (
                  <View testID={"pricing-card-" + item.p.id} style={{ flex: 1 }}>
                    <ProductResult
                      r={item}
                      a={a}
                      hidden={hidden}
                      onlySaved={saving}
                      selected={ids.has(item.p.id)}
                      pick={selecting || saving || pinning ? () => changeIds(toggle(ids, item.p.id)) : undefined}
                    />
                  </View>
                )}
              />
            </Animated.View>
            {(!!error || offline) && <Banner message={offline ? "اتصلي بالإنترنت قبل الحفظ." : error} />}
            <View style={{ backgroundColor: c.surface, paddingHorizontal: 12, paddingVertical: 5, gap: 4 }}>
              {busy ? <Txt>عم نحفظ التغييرات…</Txt> : foot}
            </View>
          </>
        )}
        {check.modal}
      </View>
    </View>
  );
}
