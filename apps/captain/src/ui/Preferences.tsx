// «الإعدادات»: the directory says how everything stands, each section is a page of its own under it, and the search brings the controls themselves.
// Whatever he changes is one draft for the phone, his account and the shipping settings. One bar at the foot of each page counts it (every change
// opens three leaves of the flower), keeps it, and takes any of it back: one change is kept at once, several are read first. Nothing changes in the
// app before that. Leaving with changes asks, whichever way he leaves. New colours open from the finger that kept them.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Platform, View, type ScrollView } from "react-native";
import { useAnimatedValue } from "./animation";
import * as Haptics from "expo-haptics";
import { DayFlower, L, Landing, LeafButton, LeafIcon, Lit, Note, PageScroll, PaperPage, RoundButton, Row, Rows, SearchField, Section, changesCount, draftChanges, landRun, leaf, undoChange, useLeaf, type Change } from "@naturecare/ui";
import { accountChanges, accountNow, accountOf, accountPatch, accountProblem, isAccountKey, undoAccount, type AccountSettings } from "../domain/accountSettings";
import { countAr } from "../domain/arabic";
import type { CartLine } from "../domain/operations";
import type { CaptainSettings } from "../domain/operations34";
import { prefFields, sectionOf } from "../domain/prefChanges";
import { normalizePreferences, type Preferences } from "../domain/preferences";
import { findSettings, resettable, resetTo, screenOf, sectionNow, sections, settings, work, type SettingSection, type SettingWay } from "../domain/settings";
import { InnerPages } from "./InnerPages";
import { palettes } from "./palettes";
import { PendingProvider, usePendingRegistry } from "./PendingChanges";
import { Empty, Sheet, useMotion } from "./primitives";
import { CardWindow, PhoneKeeps, SettingBlock } from "./SettingBlocks";
import { DeskProvider, UNSAVED, line, type Desk, type Message, type Say } from "./SettingDesk";
import { CircularReveal } from "./ThemeStudio";

const native = Platform.OS !== "web";
type Way = SettingWay["id"];
/** What the review calls a change that a section keeps by itself. */
type Item = Change & { section?: SettingSection };
export type PreferencesProps = {
  value: Preferences;
  /** Opened on a section (the bar's slots from the sections, the sale's from the sale): its way back leaves the settings. */ start?: SettingSection; /** The setting he looked for: brought into view and lit. */ light?: string;
  /** The section that stood open when he went to one of the phone's pages, and where he left each page. */ was: { section: SettingSection | null; places: Map<string, number> };
  onSection: (section: SettingSection | null) => void;
  /** Saves the phone's settings; rejects when it could not. */ save: (next: Preferences) => Promise<void>;
  /** The settings kept in his account; undefined until the server gives them. */ account?: CaptainSettings; saveAccount: (patch: Record<string, unknown>) => Promise<void>;
  /** The server can be asked now. */ online: boolean;
  /** The shipping officer's own settings; their section shows only when given. */ shipping?: React.ReactNode;
  captain: string; currency: string; cart: CartLine[]; packing: Desk["packing"]; lock: Desk["lock"]; say: Say;
  /** The phone: whether his notices arrive, whether it can ring, the version, and who he is. */ phone: { off: boolean; ring: boolean; version: string; found?: string; me: string };
  onTurnOn: () => void; onWay: (way: Exclude<Way, "shipping" | "sign-out">) => void; onSignOut: (unsaved: number) => void;
  /** The app asks this before it leaves the screen another way (the phone's back, a tab): true when it held the way out. */ onGuard: (guard: ((proceed: () => void) => boolean) | null) => void;
  /** One of its own words goes when he leaves the screen. */ onGone: () => void;
};

export function PreferencesScreen({ value, start, light, was, onSection, save, account: kept, saveAccount, online, shipping, captain, currency, cart, packing, lock, say, phone, onTurnOn, onWay, onSignOut, onGuard, onGone }: PreferencesProps) {
  const motion = useMotion(), cards = usePendingRegistry();
  const [draft, setDraft] = useState(value), [mine, setMine] = useState<AccountSettings | null>(() => (kept ? accountOf(kept) : null));
  const [section, openSection] = useState<SettingSection | null>(start ?? was.section), [lit, setLit] = useState<{ id: string; at: number } | null>(light ? { id: light, at: 0 } : null);
  const [query, setQuery] = useState(""), [message, openMessage] = useState<Message>("wa_no_answer"), [sheet, setSheet] = useState<"review" | "reset" | null>(null);
  const [leaving, setLeaving] = useState<{ go: () => void; /** Only what the shipping page holds. */ part?: boolean } | null>(null), [saving, setSaving] = useState(false), [error, setError] = useState("");
  // A change kept elsewhere (another phone, a sign-in) replaces an untouched draft; a touched one stays. While this screen saves, what it saved
  // passes through and, on a failure, back again: none of that is taken.
  const [base, setBase] = useState(value), saved = useMemo(() => (kept ? accountOf(kept) : null), [kept]), [savedBase, setSavedBase] = useState(saved);
  if (base !== value) { setBase(value); if (!saving && !draftChanges(base, draft, prefFields).length) setDraft(value); }
  if (savedBase !== saved) { setSavedBase(saved); if (!mine || (saved && savedBase && !saving && !accountChanges(savedBase, mine).length)) setMine(saved); }
  const own = useMemo(() => draftChanges(value, draft, prefFields), [value, draft]), theirs = useMemo(() => (saved && mine ? accountChanges(saved, mine) : []), [saved, mine]);
  const items: Item[] = [...own, ...theirs, ...(cards.count ? [{ key: "shipping", label: sections.shipping.title, before: "", after: changesCount(cards.count), section: "shipping" as const }] : [])];
  const changes = own.length + theirs.length + cards.count, changed = useMemo(() => new Set([...own, ...theirs].map((x) => x.key)), [own, theirs]), problem = theirs.length && mine ? accountProblem(mine) : null;
  const inSection = (s: SettingSection) => (s === "messages" ? theirs.length > 0 : s === "shipping" ? cards.count > 0 : own.some((x) => sectionOf(x.key) === s));

  const tick = () => { if (value.haptics && native) void Haptics.selectionAsync().catch(() => {}); };
  const touch = () => { tick(); setError(""); };
  /** A window comes over the page: what was offered at its foot goes. */
  const open = (next: "review" | "reset") => { onGone(); setError(""); setSheet(next); };
  const go = (next: SettingSection | null, id?: string) => { openSection(next); onSection(next); setLit(id ? { id, at: Date.now() } : null); };
  const undo = (key: string) => {
    touch();
    if (key === "shipping") cards.discardAll();
    else if (isAccountKey(key)) { if (saved) setMine((v) => v && undoAccount(v, saved, key)); }
    else setDraft((d) => undoChange(d, value, prefFields, key));
  };
  const discard = (quiet?: boolean) => {
    const phoneWas = draft, accountWas = mine;
    touch(); setDraft(value); setMine(saved); cards.discardAll();
    if (!quiet) say("أُلغيت التغييرات", { icon: "undo", ...(own.length + theirs.length ? { action: { label: "تراجع", onPress: () => { setDraft(phoneWas); setMine(accountWas); } } } : null) });
  };

  // ── Keeping: the phone's first (new colours open from the finger), then what his account keeps, then the shipping page's own. ──
  const [reveal, setReveal] = useState<{ x: number; y: number; color: string } | null>(null), pending = useRef<{ next: Preferences; resolve: () => void; reject: (e: Error) => void } | null>(null);
  const commit = (next: Preferences) => save(next).then(() => setDraft(normalizePreferences(next)), () => { throw new Error("تعذّر حفظ الإعدادات على هذا الهاتف. بقيت تغييراتك هنا، أعد المحاولة."); });
  const keepPhone = (next: Preferences, at?: { x: number; y: number }) => new Promise<void>((resolve, reject) => {
    if (at && motion && next.theme !== value.theme) { pending.current = { next, resolve, reject }; setReveal({ ...at, color: palettes[next.theme].bg }); } else commit(next).then(resolve, reject);
  });
  // The words on the toast act on the settings as they are when he presses them, not as they were when they were said.
  const now = useRef({ save, saveAccount, value, saved });
  useEffect(() => { now.current = { save, saveAccount, value, saved }; });
  const putBack = (before: Preferences, keys: string[], beforeMine: AccountSettings | null) => {
    const { save: write, saveAccount: writeMine, value: here, saved: hereMine } = now.current;
    let next = here;
    for (const key of keys) next = undoChange(next, before, prefFields, key);
    setSaving(true);
    void (async () => {
      if (keys.length) { await write(next); setDraft(normalizePreferences(next)); }
      if (beforeMine && hereMine) { await writeMine(accountPatch(hereMine, beforeMine)); setMine(beforeMine); }
      say("عادت كما كانت", { icon: "undo" });
    })().catch(() => say("تعذّرت إعادتها. غيّرها من مكانها.", { error: true })).finally(() => setSaving(false));
  };
  /** True when nothing waits any more. */
  const keep = async (at?: { x: number; y: number }, then?: () => void, part?: boolean): Promise<boolean> => {
    if (saving) return false;
    setSaving(true); setError("");
    const before = value, beforeMine = saved, next = draft, nextMine = mine, count = part ? cards.count : changes, first = items[0], later = !online && theirs.length > 0;
    let done = 0;
    try {
      // A part that is not ready stops everything before anything is kept, and shows what it lacks.
      if (cards.problem) await cards.applyAll();
      if (!part && own.length) { await keepPhone(next, at); done += own.length; }
      if (!part && theirs.length && online && beforeMine && nextMine) { await saveAccount(accountPatch(beforeMine, nextMine)); done += theirs.length; }
      await cards.applyAll();
      if (later && !part) { say(own.length ? "حُفظ ما يخص الهاتف. الباقي ينتظر الاتصال" : "هذه الإعدادات تُحفظ في حسابك وتنتظر الاتصال", { icon: "replyWait" }); return false; }
      const text = count === 1 ? `حُفظ: ${first.label}` : count === 2 ? "حُفظ التغييران" : `حُفظت ${changesCount(count)}`, keys = draftChanges(before, normalizePreferences(next), prefFields).map((x) => x.key);
      say(text, { icon: "checkc", ...(then || cards.count ? null : { action: { label: "تراجع", onPress: () => putBack(before, own.length ? keys : [], theirs.length ? beforeMine : null) } }) });
      then?.();
      return true;
    } catch (e) {
      const why = e instanceof Error && e.message ? e.message : "تعذّر الحفظ. بقيت تغييراتك هنا، أعد المحاولة.";
      setError(done ? "حُفظ ما يخص الهاتف. " + why : why);
      return false;
    } finally { setSaving(false); }
  };

  // ── Leaving with changes, another way than the arrow (a tab, the phone's back): the same question. ──
  const closeSheet = useRef<(() => void) | null>(null), gone = useRef(onGone);
  useEffect(() => { gone.current = onGone; });
  useEffect(() => () => gone.current(), []);
  useEffect(() => {
    onGuard(changes ? (proceed) => { gone.current(); setSheet(null); setLeaving({ go: proceed }); return true; } : null);
    return () => onGuard(null);
  }, [changes, onGuard]);
  // Nothing is left to read: the review closes itself, unless it is saving.
  useEffect(() => { if (sheet === "review" && !changes && !saving) closeSheet.current?.(); }, [sheet, changes, saving]);
  // What the shipping page holds goes with the page: it is asked about when he leaves that page alone.
  const back = () => { if (section === "shipping" && cards.count) setLeaving({ go: () => go(null), part: true }); else go(null); };

  const can = { shipping: !!shipping, messages: !!mine, lock: !!lock };
  const fix = () => {
    if (problem) { if (problem.key === "wa_no_answer" || problem.key === "wa_phone_off") openMessage(problem.key); setSheet(null); go("messages", problem.key === "work_end" ? "hours" : "templates"); }
  };
  const one = items.length === 1 && changes === 1 ? items[0] : null;
  const bar = !changes && !error ? null : (
    <Landing key="bar" ms={200} gentle style={{ gap: 10 }} testID="prefs-footer">
      {!!error && <Note icon="unavailable" tone="bad" alert testID="prefs-error">{error}</Note>}
      {changes > 0 && (
        <View testID="changes-bar" style={[line, { gap: 10 }]}>
          <DayFlower lit={Math.min(24, changes * 3)} size={48} />
          <View accessibilityLiveRegion="polite" style={{ flex: 1, minWidth: 0 }}>
            <L weight={700}>{one ? one.label : countAr(changes, { one: "تغيير لم يُحفظ", two: "تغييران لم يُحفظا", few: "تغييرات لم تُحفظ", many: "تغييراً لم يُحفظ" })}</L>
            {one ? <FromTo change={one} /> : <Quiet>{items.map((x) => x.label).join("، ")}</Quiet>}
          </View>
          {one && !saving && <RoundButton icon="undo" label={`تراجع عن ${one.label}`} onPress={() => undo(one.key)} />}
        </View>
      )}
      {changes > 0 && (problem ? <LeafButton testID="prefs-fix" kind="dangerQuiet" label={`صحّح ${problem.name}`} onPress={fix} />
        : one ? <LeafButton testID="prefs-save" label="احفظ التغيير" busy={saving} onPress={(event) => void keep(where(event))} />
          : <LeafButton testID="prefs-review-open" label="راجعها واحفظ" busy={saving} onPress={() => open("review")} />)}
    </Landing>
  );

  const desk: Desk = {
    value, draft, changed, currency, packing, lock, message, openMessage, onPermissions: () => onWay("permissions"),
    // While the bar stands at the foot, what is said comes from above.
    say: (text, more) => say(text, { high: changes > 0, ...more }),
    set: (patch) => { touch(); setDraft((d) => ({ ...d, ...patch })); },
    account: mine ? { draft: mine, captain, set: (patch) => { setError(""); setMine((v) => v && { ...v, ...patch }); } } : null,
  };
  const depth = section && section !== start ? 1 : 0;
  return (
    <PendingProvider registry={cards.registry}>
      <DeskProvider value={desk}>
        <InnerPages id={section ?? "all"} depth={depth} back={depth ? back : undefined} backLabel="رجوع إلى الإعدادات" places={was.places}>
          {section ? <SectionPage key={section} section={section} foot={bar} light={lit} shipping={shipping} />
            : <Directory foot={bar} query={query} onQuery={setQuery} can={can} now={mine} draft={draft} dot={(s) => (inSection(s) ? UNSAVED : undefined)} lock={lock} phone={phone} onTurnOn={onTurnOn} onSection={go}
              onWay={(way) => (way === "shipping" ? go("shipping") : way === "sign-out" ? onSignOut(changes) : onWay(way))} onReset={() => open("reset")} />}
        </InnerPages>
      </DeskProvider>
      {sheet === "review" && (
        <Sheet testID="prefs-review" title="قبل الحفظ" detail={changesCount(changes)} closeRef={closeSheet} closeDisabled={saving} onClose={() => setSheet(null)} holdHeight steady
          footer={<>
            <LeafButton testID="prefs-review-apply" label={changes > 1 ? "احفظها كلها" : "احفظ التغيير"} busy={saving} soft={!!problem} onPress={(event) => { if (problem) return fix(); void keep(where(event)).then((done) => { if (done) closeSheet.current?.(); }); }} />
            {!saving && <LeafButton testID="prefs-discard" kind="text" label="ألغِ كل التغييرات" onPress={() => { closeSheet.current?.(); discard(); }} />}
          </>}>
          {!!error && <Note icon="unavailable" tone="bad" alert>{error}</Note>}
          <Rows ground>{items.map((x) => <ChangeRow key={x.key} change={x} onUndo={saving ? undefined : () => undo(x.key)} />)}</Rows>
          {cart.length > 0 && (changed.has("privateProfit") || changed.has("saleMargin")) && <Note icon="cart" tone="warn" title="في سلة البيع منتجات الآن">يتغيّر سعر ما لم تكتب ربحه بيدك.</Note>}
          {!online && theirs.length > 0 && <Note icon="replyWait" tone="warn">الرسائل والمتابعة تُحفظ في حسابك وتنتظر الاتصال. الباقي يُحفظ على الهاتف الآن.</Note>}
          {!!problem && <Note icon="unavailable" tone="bad" title={problem.name}>{problem.text}</Note>}
        </Sheet>
      )}
      {sheet === "reset" && <ResetSheet draft={draft} closeRef={closeSheet} onClose={() => setSheet(null)} onReset={(chosen) => { touch(); setDraft((d) => resetTo(d, chosen)); setSheet("review"); }} />}
      {leaving && (
        <LeaveSheet items={leaving.part ? items.filter((x) => x.key === "shipping") : items} ready={!problem && (online || leaving.part || !theirs.length)} saving={saving} error={error} onStay={() => { setLeaving(null); setError(""); }}
          onKeep={(at) => { const { go: proceed, part } = leaving; void keep(at, () => { setLeaving(null); proceed(); }, part); }}
          onDrop={() => { const { go: proceed, part } = leaving; if (part) cards.discardAll(); else discard(true); setLeaving(null); proceed(); say("خرجت دون حفظ التغييرات", { icon: "undo" }); }} />
      )}
      <CircularReveal at={reveal}
        onCovered={() => { const p = pending.current; if (!p) return; pending.current = null; commit(p.next).then(p.resolve, (e: Error) => { setReveal(null); p.reject(e); }); }}
        onDone={() => setReveal(null)} />
    </PendingProvider>
  );
}
const where = (event: { nativeEvent: { pageX: number; pageY: number } }) => ({ x: event.nativeEvent.pageX, y: event.nativeEvent.pageY });

function Quiet({ children }: { children: React.ReactNode }) { const c = useLeaf(); return <L size={13} color={c.muted} numberOfLines={1}>{children}</L>; }
/** What it was, and what it becomes. */
function FromTo({ change }: { change: Change }) {
  const c = useLeaf();
  if (!change.before) return <L size={13} weight={700}>{change.after}</L>;
  return (
    <View accessible accessibilityLabel={`من ${change.before} إلى ${change.after}`} style={[line, { gap: 6, flexWrap: "wrap" }]}>
      <L size={13} color={c.muted} style={{ textDecorationLine: "line-through" }}>{change.before}</L><LeafIcon name="leftArrow" size={14} color={c.muted} /><L size={13} weight={700} style={{ flexShrink: 1 }}>{change.after}</L>
    </View>
  );
}
function ChangeRow({ change, onUndo }: { change: Item; onUndo?: () => void }) {
  return (
    <View testID={"change-" + change.key} style={[line, { gap: 10, minHeight: 64, paddingVertical: 6, paddingRight: 16, paddingLeft: 8 }]}>
      <View style={{ flex: 1, minWidth: 0 }}><L weight={600}>{change.label}</L><FromTo change={change} /></View>
      {onUndo && <RoundButton quiet icon="undo" label={`تراجع عن ${change.label}`} onPress={onUndo} />}
    </View>
  );
}
function LeaveSheet({ items, ready, saving, error, onStay, onKeep, onDrop }: { items: Item[]; ready: boolean; saving: boolean; error: string; onStay: () => void; onKeep: (at: { x: number; y: number }) => void; onDrop: () => void }) {
  const close = useRef<(() => void) | null>(null);
  return (
    <Sheet testID="prefs-leave" title="تغييراتك لم تُحفظ" onClose={onStay} closeRef={close} closeDisabled={saving}
      footer={<>
        {ready && <LeafButton testID="prefs-leave-apply" label="احفظها واخرج" busy={saving} onPress={(event) => onKeep(where(event))} />}
        <LeafButton testID="prefs-leave-discard" kind="dangerQuiet" label="اخرج دون حفظها" disabled={saving} onPress={onDrop} />
        <LeafButton testID="prefs-leave-stay" kind="text" label="ابقَ في الإعدادات" disabled={saving} onPress={() => close.current?.()} />
      </>}>
      {!!error && <Note icon="unavailable" tone="bad" alert>{error}</Note>}
      <Rows ground>{items.map((x) => <ChangeRow key={x.key} change={x} />)}</Rows>
    </Sheet>
  );
}
function ResetSheet({ draft, onReset, onClose, closeRef }: { draft: Preferences; onReset: (chosen: ReturnType<typeof resettable>[number]["section"][]) => void; onClose: () => void; closeRef: React.MutableRefObject<(() => void) | null> }) {
  const all = resettable(draft), [chosen, choose] = useState<ReturnType<typeof resettable>[number]["section"][]>([]);
  return (
    <Sheet testID="prefs-reset-sheet" title="ماذا تعيد إلى أصله؟" detail="لا يُطبَّق شيء حتى تراجعه وتحفظه" onClose={onClose} closeRef={closeRef}
      footer={all.length ? <LeafButton testID="prefs-reset-go" disabled={!chosen.length} label={chosen.length ? `راجع ${chosen.length === 1 ? "القسم المختار" : chosen.length === 2 ? "القسمين" : "الأقسام"} قبل الحفظ` : "اختر قسماً واحداً على الأقل"} onPress={() => onReset(chosen)} />
        : <LeafButton kind="second" label="كل الإعدادات على أصلها" onPress={() => closeRef.current?.()} />}>
      <Rows ground>
        {all.map(({ section, names }) => (
          <Row key={section} testID={"reset-" + section} mark="check" on={chosen.includes(section)} title={sections[section].title} note={names.join("، ")} onPress={() => choose((was) => (was.includes(section) ? was.filter((x) => x !== section) : [...was, section]))} />
        ))}
      </Rows>
    </Sheet>
  );
}

function Directory({ foot, query, onQuery, can, now, draft, dot, lock, phone, onTurnOn, onSection, onWay, onReset }: {
  foot: React.ReactNode; query: string; onQuery: (text: string) => void; can: Parameters<typeof findSettings>[1]; now: AccountSettings | null; draft: Preferences; dot: (section: SettingSection) => string | undefined;
  lock: Desk["lock"]; phone: PreferencesProps["phone"]; onTurnOn: () => void; onSection: (section: SettingSection, id?: string) => void; onWay: (way: Way) => void; onReset: () => void;
}) {
  const c = useLeaf(), found = findSettings(query, can), searching = !!query.trim(), shown = found.ways.filter((w) => w.id !== "ring" || phone.ring);
  const row = (id: SettingSection) => (
    <Row key={id} testID={"settings-" + id} icon={sections[id].icon} title={sections[id].title} dot={dot(id)} onPress={() => onSection(id)}
      note={id === "messages" ? (now ? accountNow(now) : undefined) : id === "shipping" ? "المواعيد ورسوم التحصيل ورسالة التذكير" : sectionNow(id, draft, id === "money" && lock ? { lock: lock.on } : undefined)} />
  );
  return (
    <PaperPage title="الإعدادات" titleTestID="page-title" testID="preferences-screen" foot={foot}
      fixed={<SearchField quiet label="بحث في الإعدادات" placeholder="ابحث: خط، سحب، ربح، بصمة" testID="prefs-search" value={query} onChange={onQuery} />}>
      <PageScroll testID="preferences">
        {searching ? (
          found.blocks.length || shown.length ? (
            <View testID="pref-found">
              {found.blocks.map((setting) => (
                <View key={setting.id} style={{ paddingTop: 6 }}>
                  <Lit past={6} accessibilityRole="button" accessibilityLabel={`${setting.title}، افتح ${sections[setting.section].title}`} onPress={() => onSection(setting.section, setting.id)} style={[line, { alignSelf: "flex-end", gap: 6, minHeight: 48 }]}>
                    <L size={13} weight={600} color={c.primary}>{sections[setting.section].title}</L><LeafIcon name="leftArrow" size={14} color={c.primary} />
                  </Lit>
                  <SettingBlock id={setting.id} solo />
                </View>
              ))}
              {shown.length > 0 && <Rows style={{ marginTop: 12 }}>{shown.map((way) => <Row key={way.id} icon={way.icon} title={way.title} onPress={() => onWay(way.id)} />)}</Rows>}
            </View>
          ) : <Empty icon="search" title="لا إعداد بهذا الاسم" detail="جرّب كلمة أقصر، مثل: خط، اهتزاز، قفل."><LeafButton kind="second" size="small" label="اعرض كل الإعدادات" onPress={() => onQuery("")} /></Empty>
        ) : (
          <View testID="pref-sections">
            {phone.off && <Rows><Row icon="bell" tone="warn" title="الطلبات الجديدة لا تصلك والتطبيق مغلق" note="فعّل الإشعارات على هذا الهاتف" onPress={onTurnOn} /></Rows>}
            <Section title="عملك" first={!phone.off} /><Rows>{work.filter((id) => (id === "shipping" ? can.shipping : id === "messages" ? can.messages : true)).map(row)}</Rows>
            <Section title="شاشتك" /><Rows>{screenOf.map(row)}</Rows>
            <Section title="هذا الهاتف" />
            <Rows>
              {row("money")}
              <Row testID="settings-diagnostics" icon="bell" title="وصول الإشعارات" note={phone.off ? "متوقفة من إعدادات الهاتف" : "افحص أن الطلب الجديد يصلك"} noteColor={phone.off ? c.warn : undefined} onPress={() => onWay("diagnostics")} />
              {phone.ring && <Row testID="settings-ring" icon="flash" title="رنين الطلب السريع" note="دقيقة كاملة حتى تقبل أو تعتذر" onPress={() => onWay("ring")} />}
              <Row testID="settings-updates" icon="refresh" title="تحديث التطبيق" note={phone.found ? `الإصدار ${phone.found} متاح` : `أنت على ${phone.version}`} onPress={() => onWay("updates")} />
              <Row testID="settings-profile" icon="user" title="بطاقتي" note={phone.me} onPress={() => onWay("profile")} />
            </Rows>
            <Rows style={{ marginTop: 24 }}><Row testID="prefs-reset" icon="undo" title="أعد الإعدادات الأصلية" note="تختار ما يعود، وتراجعه قبل الحفظ" onPress={onReset} /></Rows>
            <LeafButton testID="sign-out" kind="dangerQuiet" icon="logout" label="الخروج من هذا الحساب" onPress={() => onWay("sign-out")} style={{ marginTop: 24 }} />
          </View>
        )}
      </PageScroll>
    </PaperPage>
  );
}

/** A section: its settings one under the other. The one he was looking for is brought to him and lit for a moment. */
function SectionPage({ section, foot, light, shipping }: { section: SettingSection; foot: React.ReactNode; light: { id: string; at: number } | null; shipping?: React.ReactNode }) {
  const scroll = useRef<React.ElementRef<typeof ScrollView>>(null), [tops, setTops] = useState<Record<string, number>>({}), done = useRef(0), top = light ? tops[light.id] : undefined;
  useEffect(() => {
    if (top === undefined || !light || done.current === light.at + 1) return;
    done.current = light.at + 1;
    scroll.current?.scrollTo({ y: Math.max(0, top - 40), animated: false });
  }, [top, light]);
  return (
    <PaperPage title={sections[section].title} titleTestID="page-title" testID={"pref-section-" + section} foot={foot}>
      {section === "cards" && <CardWindow />}
      <PageScroll ref={scroll} testID="preferences">
        {section === "shipping" ? shipping : settings.filter((s) => s.section === section).map((s) => (
          <View key={s.id} onLayout={light ? (event) => { const y = event.nativeEvent.layout.y; setTops((was) => (was[s.id] === y ? was : { ...was, [s.id]: y })); } : undefined}>
            {light?.id === s.id && <Glow key={light.at} />}
            <SettingBlock id={s.id} />
          </View>
        ))}
        {section === "money" && <PhoneKeeps />}
      </PageScroll>
    </PaperPage>
  );
}
function Glow() {
  const c = useLeaf(), at = useAnimatedValue(0.34);
  useEffect(() => landRun(Animated.timing(at, { toValue: 0, duration: 1100, delay: 260, useNativeDriver: native }), () => at.setValue(0), 1400), [at]);
  return <Animated.View pointerEvents="none" style={[{ position: "absolute", top: 4, bottom: 4, left: -10, right: -10, backgroundColor: c.accent, opacity: at }, leaf("body")]} />;
}
