// The two pages of pricing, «ساعدني» and «قوالبي», for a team or for her own customers. What differs (the server's
// calls, the scope of a template, the automatic pricing) comes in `journey`; the steps, the words and the motion are one.
import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Keyboard, StyleSheet, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { ScreenTransition, SkeletonList, useToast } from "@naturecare/ui";
import { duration } from "@naturecare/ui/src/motion";
import { useNotify } from "../../design/Feedback";
import { space } from "../../design/tokens";
import { Problem } from "../supervisor/parts";
import { copyName, openingDraft, outside, type Auto, type Bound, type Card, type Desk, type Draft,type Releases,type Tiers } from "./desk.ts";
import { PlanDesk, ScopePicker, type Notice, type Ready } from "./PlanDesk";
import type { Answer, Backend, Save, Taken } from "./service.ts";
import type { PricingStore, Result } from "./store.ts";
import { TemplateLibrary } from "./TemplateLibrary";
import {PinReview,PlanReceipt,type Review,type Receipt} from "./PinReview";
import {planStops} from "./PlanSlider";
import {ThemeProvider,useAppearance} from "../../design/Theme";
import { PageHead } from "./Window";

export type Journey<Data> = {
  /** Whose drafts these are: the account, and its team. */
  key: string;
  title: string; nameLimit: number; hidden?: boolean;
  store: PricingStore<Data>; backend: Backend<Data>;
  desk: (data: Data, scope: string) => Desk;
  cards: (data: Data, desk: Desk) => Card[];
  auto?: (data: Data) => Auto | undefined;
  setAuto?: (card: Card, on: boolean, replace?: string) => Promise<Data & Answer>;
  /** The products themselves moved: read them again before she tries again. */
  refresh?: () => void;
};
export type Start = "desk" | "library";
type Page = { k: "library" } | { k: "desk"; from?: Card; create?: boolean } | { k: "edit"; card: Card };

/** What she had typed and not sent, by journey and scope, while the app is open: closing the screen loses nothing. */
const drafts = new Map<string, Draft>();
const keep = (key: string, draft: Draft) => { drafts.set(key, draft); };

export function PricingRoom<Data>({ journey, start, plan, said, scope, onScope, onApplied, onClose, backRef,onUndo }: {
  onUndo?:(ticket:string)=>void; journey: Journey<Data>; start: Start;
  /** The plan to open on, from a suggestion elsewhere in the app. Nothing is applied before her tap. */
  plan?: string;
  /** What she is told as it opens. */
  said?: Notice; scope: string; onScope: (id: string) => void;
  onApplied: (answer: Result<Data>, desk: Desk) => void; onClose: () => void;
  /** True when a page inside took Back. */
  backRef?: React.Ref<() => boolean>;
}) {
  const { store, backend, nameLimit } = journey;
  const view = useSyncExternalStore(store.subscribe, store.get, store.get);
  const { data, busy, checking, unsure } = view;
  const notify = useNotify(), toast = useToast();
  const appearance=useAppearance();
  const [night,toggle]=useState(appearance.theme==="night");
  const [review,setReview]=useState<Review>();
  const [receipt,setReceipt]=useState<Receipt>();
  const [stack, setStack] = useState<Page[]>([{ k: start }]);
  const [returning, setReturning] = useState(false);
  const page = stack[stack.length - 1];
  const [notice, setNotice] = useState<Notice | undefined>(said);
  const [name, setName] = useState<string | null>(null);
  const [taken, setTaken] = useState<Taken>();
  /** The template of the same name she chose to replace, before the save that does it. */
  const [replacing, setReplacing] = useState<Taken>();
  const [limits, setLimits] = useState<Record<number, Bound>>();
  const [done, setDone] = useState<string>();
  const [, redraw] = useState(() => { if (plan) keep(`${journey.key}|scope:${scope}`, { plan, edits: {} }); return 0; });
  // The template this screen may create: the same save sent twice is one template.
  const [saveId, setSaveId] = useState(() => randomUUID());
  const [now] = useState(Date.now);
  const alive = useRef(true), leaving = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { if (!store.get().busy) void store.read(); }, [store]);

  const desk = useMemo(() => data && journey.desk(data, scope), [data, journey, scope]);
  const cards = useMemo(() => data && desk ? journey.cards(data, desk) : [], [data, desk, journey]);
  // A template of a team belongs to a category; its screen covers that category and says so.
  const card = page.k === "edit" ? page.card : page.k === "desk" ? page.from : undefined;
  const cardScope = card?.category === undefined ? page.k === "edit" ? "" : scope : card.category ?? "";
  const pageDesk = useMemo(() => !data || !desk ? undefined : cardScope === scope ? desk : journey.desk(data, cardScope), [data, desk, journey, cardScope, scope]);

  const clean = () => { setNotice(undefined); setTaken(undefined); setLimits(undefined); };
  const rename = (next: string | null) => { setTaken(undefined); setReplacing(undefined); setName(next); };
  const go = (next: Page) => { Keyboard.dismiss(); clean(); rename(next.k === "edit" ? next.card.name : next.k === "desk" && next.create ? "" : null); setReturning(false); setStack(s => [...s, next]); };
  const back = useCallback(() => {
    if (store.get().busy || leaving.current) return true;
    if (stack.length < 2) return false;
    Keyboard.dismiss();
    setNotice(undefined); setTaken(undefined); setReplacing(undefined); setLimits(undefined); setName(null); setReturning(true);
    setStack(s => s.slice(0, -1));
    return true;
  }, [stack.length, store]);
  useImperativeHandle(backRef, () => back, [back]);
  const leave = () => { if (!back()) onClose(); };

  const draftKey = [journey.key, page.k === "edit" || card ? "template:" + card?.id : "scope:" + cardScope].join("|");
  const draft: Draft = drafts.get(draftKey) ?? (card ? { plan: "template", edits: {} } : pageDesk ? openingDraft(pageDesk) : { plan: "", edits: {} });
  const setDraft = (next: Draft) => { keep(draftKey, next); if (next.plan !== draft.plan) setLimits(undefined); setNotice(undefined); redraw(n => n + 1); };

  const fail = (e: unknown) => {
    notify(false);
    if (!alive.current) return;
    setNotice(store.get().unsure
      ? { tone: "danger", message: (e as Error).message, action: { title: "تحقّقي من النتيجة", onPress: () => { void check(); } } }
      : { tone: "danger", message: e instanceof Error ? e.message : "تعذّر الإتمام. أعيدي المحاولة." });
  };
  /** Everything but `ok`: nothing was written, and the numbers on screen are already the server's new ones. */
  const explain = (r: Result<Data>, from?: Card) => {
    notify(false);
    const warn = (message: string) => setNotice({ tone: "warning", message });
    switch (r.status) {
      case "limits": {
        const found = Object.fromEntries((r.tiers ?? []).map(t => [t.tier, { min: t.min ?? 0, max: t.max }]));
        if (from) go({ k: "desk", from });
        setLimits(found);
        return warn("تغيّرت الحدود المسموحة. صحّحي النسبة المعلّمة فقط، ولم يتغيّر أي سعر.");
      }
      case "changed":
        if (r.reason === "plan") return warn("عدّلت الإدارة نسب هذه الخطة قبل قليل. هذه نسبها الجديدة، ولم يتغيّر أي سعر.");
        if (r.reason === "template") return warn("تغيّر هذا القالب من جهاز آخر. راجعي نسبه الجديدة ثم طبّقيه.");
        journey.refresh?.();
        return warn("تغيّرت الأسعار أو المنتجات قبل التطبيق. حدّثنا الأرقام، ولم يتغيّر أي سعر.");
      case "nothing": return setNotice({ tone: "info", message: "الأسعار الحالية مطابقة لهذه النسب. لم يتغيّر شيء." });
      case "name_taken": return setTaken(r.template);
      case "template_gone": return warn("حُذف هذا القالب من جهاز آخر.");
      case "auto_replace": return warn("تغيّر القالب التلقائي من جهاز آخر. راجعي الحالة ثم أعيدي المحاولة.");
      case "auto_active": return warn("أصبح هذا القالب يعمل على المنتجات الجديدة. أعيدي الحذف لتأكيد إيقافه.");
      default: return warn("تغيّر هذا القالب من جهاز آخر. حدّثناه الآن.");
    }
  };
  const applied = (r: Result<Data>, from: Desk, id: string,reviewed?:{name:string;total:number}) => {
    notify(true);
    drafts.delete(draftKey);
    if (!alive.current) { onApplied(r, from); return; }
    leaving.current = true;
    setDone(id);
    if(reviewed){
      const ticket=r.ticket;
      setReceipt({answer:r,name:reviewed.name,remaining:Math.max(0,reviewed.total-(r.released??0)),close:()=>onApplied(r,from),
        undo:ticket&&onUndo?()=>{onClose();onUndo(ticket)}:undefined});
      return;
    }
    // The check is drawn in the button as the screen begins to give way to the new prices.
    setTimeout(() => onApplied(r, from), duration.pop);
  };
  // After an unknown result settles: a pricing that went through closes as usual, anything else is said.
  const check = async () => {
    const kind = store.get().unsure && pending.current;
    setNotice(undefined);
    try {
      const r = await store.check();
      if (r && kind) kind(r);
    } catch (e) { fail(e); }
  };
  const pending = useRef<((r: Result<Data>) => void) | undefined>(undefined);
  const send = async (kind: Parameters<typeof store.send>[0], call: () => Promise<Data & Partial<Answer>>, settle: (r: Result<Data>) => void, id?: string) => {
    clean();
    pending.current = settle;
    try {
      const r = await store.send(kind, call, id);
      if (r) settle(r);
    } catch (e) { fail(e); }
  };

  // The dialog owns no pricing state. Until its final action the store and the
  // backend have received nothing. Bind the exact version and both quoted prices.
  const confirmPins=(from:Desk,tiers:Tiers,title:string,save:boolean,inspect:boolean,run:(selected:Releases,reviewed?:{name:string;total:number})=>void)=>{
    if(store.get().busy||store.get().unsure||leaving.current)return;
    const items=from.pins?.(tiers)??[];
    if(!items.length){run({});return}
    Keyboard.dismiss();
    setReview({items,name:title,count:from.outcome(tiers).products,save,inspect,scope:from.scopes.find(s=>s.id===from.scope)?.name??"",commit:pins=>{
      setReview(undefined);
      if(store.get().data!==data){setNotice({tone:"warning",message:"تغيّرت الأسعار. راجعي المثبّتات من جديد."});return}
      run(pins,{name:title,total:items.length})
    }})
  };
  const applyCard = (chosen: Card) => {
    if (!data || !desk) return;
    const own = chosen.category === undefined ? desk : journey.desk(data, chosen.category ?? "");
    if (outside(own, chosen).length) { go({ k: "desk", from: chosen }); setNotice({ tone: "warning", message: "تغيّرت الحدود المسموحة منذ حفظ القالب. صحّحي النسبة المعلّمة فقط." }); return; }
    const plan = { limits: chosen.limits, values: chosen.values };
    confirmPins(own,plan,chosen.name,false,false,(releases,reviewed)=>{
      const op=randomUUID(),outcome=own.outcome(plan,releases);
      void send("apply", () => backend.apply(data, own, { op, plan, base: null, template: { id: chosen.id, version: chosen.version }, outcome,releases }),
        r => r.status === "ok" ? applied(r, own, chosen.id,reviewed) : explain(r, chosen), chosen.id);
    });
  };

  const sendDesk = ({ plan, base, name: label,custom }: Ready, saveOnly = false,inspect=false) => {
    if (!data || !pageDesk) return;
    const from = pageDesk, editing = page.k === "edit" ? page.card : undefined;
    const save: Save | null = label === null ? null
      : { id: editing?.id ?? saveId, name: label, ...(editing && { version: cards.find(c => c.id === editing.id)?.version ?? editing.version }), ...(replacing && { replace: replacing.id }) };
    const commit=(releases:Releases,reviewed?:{name:string;total:number})=>{
    const outcome=from.outcome(plan,releases);
    if (editing || saveOnly || (save && !outcome.count)) {
      void send("save", () => backend.save(data, from, plan, save!), r => {
        if (r.status !== "ok") return explain(r);
        notify(true);
        drafts.delete(draftKey);
        setSaveId(randomUUID());
        toast.show({ meaning: "done", title: "حُفظ القالب", message: "أسعاركِ الحالية بقيت كما هي." });
        if (!back()) rename(null);
      });
      return;
    }
    const op = randomUUID(), kept = card && !save && draft.plan === "template" && String(plan.values) === String(card.values) ? { id: card.id, version: card.version } : null;
    void send("apply", () => backend.apply(data, from, { op, plan, base, template: kept, save, outcome,releases }), r => r.status === "ok" ? applied(r, from, "desk",reviewed) : explain(r));
    };
    if(editing||saveOnly)commit({});
    else confirmPins(from,plan,custom?"مخصّص":planStops(from).find(p=>p.key===base)?.name??card?.name??"مخصّص",!!save,inspect,commit);
  };

  const update = async (chosen: Card, save: Save, message: string) => {
    if (!data) return false;
    const from = journey.desk(data, chosen.category ?? "");
    let saved = false;
    await send("save", () => backend.save(data, from, { limits: chosen.limits, values: chosen.values }, save), r => {
      if (r.status !== "ok") return explain(r);
      saved = true;
      notify(true);
      toast.show({ meaning: "done", title: message });
    }, chosen.id);
    return saved;
  };
  const remove = async (chosen: Card) => {
    let gone = false;
    await send("remove", () => backend.remove({ id: chosen.id, version: chosen.version, stopAuto: chosen.auto }), r => {
      if (r.status !== "ok" && r.status !== "template_gone") return explain(r);
      gone = true;
      drafts.delete(journey.key + "|template:" + chosen.id);
      notify(true);
      toast.show({ meaning: "done", title: "حُذف القالب", message: "أسعاركِ الحالية بقيت كما هي." });
    }, chosen.id);
    return gone;
  };

  if (!data || !desk || !pageDesk) return (
    <View style={styles.fill}>
      <PageHead title={start === "library" ? "قوالبي" : journey.title} onBack={leave} />
      {view.error ? <Problem message={view.error} retry={() => { void store.read(); }} /> : <View style={styles.wait}><SkeletonList count={5} lines={1} amount /></View>}
    </View>
  );
  const nameProblem = taken && `لديكِ قالب باسم «${taken.name}». غيّري الاسم أو استبدليه.`;
  return (
    <ThemeProvider value={{...appearance,theme:night?"night":appearance.theme==="night"?"nature":appearance.theme}}><ScreenTransition kind={returning ? "slideBack" : "slideIn"} transitionKey={stack.length + page.k} initial={false} duration={duration.enter}>
      {page.k === "library" ? (
        <TemplateLibrary title={journey.title} cards={cards} now={now} auto={journey.auto?.(data)} notice={notice}
          scope={cards.some(c => c.category === undefined) ? <ScopePicker desk={desk} busy={!!busy} onScope={onScope} /> : undefined}
          categoryName={id => desk.scopes.find(s => s.id === id)?.name ?? "تصنيف غير متاح"} busy={!!busy || unsure || !!done} busyId={view.busyId} done={done}
          nameLimit={nameLimit} nameProblem={nameProblem} onNameChange={() => { setTaken(undefined); setNotice(undefined); }}
          onApply={applyCard} onCreate={() => go({ k: "desk", create: true })} onEdit={c => go({ k: "edit", card: c })}
          onCopy={c => { void update(c, { id: randomUUID(), name: copyName(c.name, cards.map(x => x.name), nameLimit) }, "نُسخ القالب"); }}
          onRename={(c, label) => update(c, { id: c.id, version: c.version, name: label }, "تغيّر اسم القالب")} onDelete={remove}
          onAuto={journey.setAuto && ((c, on) => {
            const current = journey.auto?.(data);
            void send("auto", () => journey.setAuto!(c, on, current?.active ? current.template?.id : undefined), r => {
              if (r.status !== "ok") return explain(r);
              notify(true);
            }, c.id + ":auto");
          })} onBack={leave} />
      ) : (
        <PlanDesk key={draftKey} desk={pageDesk} source={card} draft={draft} onDraft={setDraft} name={name} onName={rename}
          nameProblem={nameProblem} onReplace={taken && (() => { setReplacing(taken); setTaken(undefined); })} nameHint={replacing && `سيحلّ محلّ «${replacing.name}» القديم عند الحفظ. أسعاركِ الحالية لا تتأثّر بذلك.`} nameLimit={nameLimit} limits={limits} notice={notice} busy={!!busy} locked={unsure} done={!!done} checking={checking}
          hidden={journey.hidden} editing={page.k === "edit"} creating={page.k === "desk" && page.create} onScope={id => { clean(); onScope(id); }} onTheme={()=>toggle(v=>!v)} onLibrary={page.k==="desk"&&!page.create&&!card&&stack.length===1?()=>go({k:"library"}):undefined} onSend={sendDesk} onBack={leave} />
      )}
    </ScreenTransition>
    {review&&<PinReview review={review} close={()=>setReview(undefined)} hidden={journey.hidden}/>}
    {receipt&&<PlanReceipt value={receipt}/>}</ThemeProvider>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 }, wait: { padding: space.lg } });
