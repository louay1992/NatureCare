import React, { useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { Archive, CheckCheck, ChevronDown, ChevronUp, Megaphone, PenLine, Plus, RefreshCw } from "lucide-react-native";
import { randomUUID } from "expo-crypto";
import { ScreenTransition, Segmented, StatePanel } from "@naturecare/ui";
import { BrandLoading } from "../../design/BrandLoading";
import { Banner, Button, Field, Txt } from "../../design/kit";
import { useNotify } from "../../design/Feedback";
import { usePalette } from "../../design/Theme";
import { font, space } from "../../design/tokens";
import { useReducedMotionSetting } from "../../design/motion";
import { ValuePulse } from "../../design/ValuePulse";
import { rpc, ServerError } from "../api";
import { Progress } from "../plus/Progress";
import { Sheet, rtlRow } from "../storefront/controls";
import { maskAmounts } from "../storefront/noticePresentation";
import { dayTime } from "./data";
import { ListCard, Loading, Problem, ScreenHeader, message } from "./parts";
import { useLoad } from "./useLoad";

type Bulletin = {
  id: string; title: string; body: string; published: string; updated: boolean;
  readers: number; audience: number; archived?: string;
};
type Edit = { previous?: Bulletin; archive?: boolean };
type BoardProps = { team: string; name: string; hidden: boolean; onBack: () => void };
const pageSize = 15;

/** Each revision counts once per original recipient. A bell read is never a receipt. */
export function TeamBoard({ team, name, onBack, hidden }: BoardProps) {
  const palette = usePalette();
  const [view,setView] = useState<"live"|"archive">("live");
  const [edit,setEdit] = useState<Edit>();
  const [expanded,setExpanded] = useState<string>();
  const [paging,setPaging] = useState<{ page:string; error?:string; end?:boolean; busy?:boolean }>();
  const archived = view === "archive";
  const page = (before?:string) => rpc<Bulletin[]>("team_announcement_page", {
    p_team:team,p_archived:archived,p_before:before ?? null,
  });
  const read = useLoad(() => page(), team + ":" + view);
  const current = paging?.page === read.page ? paging : undefined;
  const more = async () => {
    const key = read.page;
    if (!key || !read.data?.length || current?.busy || read.loading) return;
    setPaging({page:key,busy:true});
    try {
      const rows = await page(read.data[read.data.length-1].id);
      read.append(key, existing => [...existing,...rows.filter(row => !existing.some(old=>old.id===row.id))]);
      setPaging({page:key,end:rows.length<pageSize});
    } catch (e) { setPaging({page:key,error:message(e)}); }
  };
  return <View style={{flex:1}} testID="team-board">
    <ScreenHeader title="إعلانات الفريق" subtitle={name} onBack={onBack} />
    <ScrollView contentContainerStyle={{gap:space.md,padding:space.lg,paddingBottom:space.xxl*2}}>
      <View style={[rtlRow,{gap:space.sm,flexWrap:"wrap"}]}>
        <Button style={{flexGrow:1}} icon={Plus} title="إعلان جديد" testID="board-new" onPress={()=>setEdit({})} />
        <Button variant="ghost" title="تحديث" icon={RefreshCw} loading={read.loading} onPress={read.reload} />
      </View>
      <Segmented label="حالة الإعلان" value={view} onChange={(v)=>{setView(v);setExpanded(undefined);}}
        options={[{key:"live",label:"المنشورة"},{key:"archive",label:"الأرشيف"}]} />
      {read.error ? <Problem message={read.error} retry={read.reload}/> : !read.data ? <Loading label="جارٍ تحميل الإعلانات" count={2}/>
        : !read.data.length ? <StatePanel title={archived ? "الأرشيف فارغ" : "أول إعلان لفريقكِ"}
          body={archived ? "تظهر هنا الإعلانات التي أوقفتِ عرضها." : "أرسلي موعداً أو تنبيهاً من «إعلان جديد». يظهر في جرس المسوّقات من دون ردود."}
          icon={<Megaphone color={palette.brand} size={26} aria-hidden/>}/>
        : <>
          <Txt kind="caption" tone="soft">نحسب فتح الإعلان نفسه مرة لكل مسوّقة، حتى لو علّمت كل إشعاراتها كمقروءة.</Txt>
          {read.data.map(row=><BoardRow key={row.id} post={row} open={expanded===row.id} hidden={hidden}
            toggle={()=>setExpanded(expanded===row.id ? undefined : row.id)} edit={setEdit}/>)}
          {!!current?.error && <Banner tone="warning" message={current.error}/>}
          {!current?.end && read.data.length>=pageSize && <Button variant="ghost" loading={!!current?.busy} disabled={read.loading}
            title={current?.error?"إعادة المحاولة":"إعلانات أقدم"} onPress={()=>void more()}/>}
        </>}
    </ScrollView>
    {edit && <Composer edit={edit} hidden={hidden} team={team} name={name} close={()=>setEdit(undefined)}
      changed={(id)=>{ setView("live"); setExpanded(id); read.reload(); }} />}
  </View>;
}

function BoardRow({post,open,hidden,toggle,edit}:{
  post:Bulletin; open:boolean; hidden:boolean; toggle:()=>void; edit:(value:Edit)=>void;
}) {
  const colors = usePalette();
  const reduced = useReducedMotionSetting();
  const title = maskAmounts(post.title,hidden);
  const masked = title !== post.title || maskAmounts(post.body,hidden) !== post.body;
  const fraction = post.audience ? post.readers/post.audience : 0;
  const line = `قرأن الإعلان · ${post.readers} من ${post.audience}`;
  const Arrow = open ? ChevronUp : ChevronDown;
  return <View style={{gap:space.xs}}>
    <ListCard testID={"board-card-"+post.id} onPress={toggle} label={title+"، "+line+(open?"، طي التفاصيل":"، عرض التفاصيل")}>
      <View style={[rtlRow,{gap:space.sm}]}>
        <Megaphone size={22} color={colors.brand} aria-hidden/>
        <View style={{flex:1}}>
          <Txt style={{fontFamily:font.bold}}>{title}</Txt>
          <Txt kind="caption" tone="soft">{(post.updated?"معدّل · ":"")+dayTime(post.published)}</Txt>
        </View>
        <Arrow size={18} color={colors.inkSoft} aria-hidden/>
      </View>
      <ValuePulse value={post.readers} style={[rtlRow,{gap:space.xs}]}>
        <CheckCheck size={18} color={colors.brand} aria-hidden/>
        <Txt tone="brand" kind="small" style={{fontFamily:font.bold,flexShrink:1}}>{line}</Txt>
      </ValuePulse>
      <Progress value={fraction} label={line} instantValue={reduced?fraction:undefined} fill={colors.brand}/>
    </ListCard>
    {open && <ScreenTransition kind="expand" fill={false}>
      <ListCard>
        <Txt>{maskAmounts(post.body,hidden)}</Txt>
        {masked && !post.archived && <Txt kind="caption" tone="soft">أظهري المبالغ قبل تعديل نص الإعلان.</Txt>}
        {post.archived ? <Txt kind="small" tone="soft">أُرشف في {dayTime(post.archived)}</Txt> :
          <View style={[rtlRow,{gap:space.sm,flexWrap:"wrap"}]}>
            <Button style={{flexGrow:1}} variant="secondary" title="تعديل" disabled={masked} icon={PenLine} onPress={()=>edit({previous:post})}/>
            <Button style={{flexGrow:1}} variant="ghost" title="أرشفة" icon={Archive} onPress={()=>edit({previous:post,archive:true})}/>
          </View>}
      </ListCard>
    </ScreenTransition>}
  </View>;
}

function Composer({edit:{previous,archive},team,name,hidden,close,changed}:{
  edit:Edit; team:string; name:string; hidden:boolean; close:()=>void; changed:(id?:string)=>void;
}) {
  const [title,setTitle] = useState(previous?.title ?? "");
  const [body,setBody] = useState(previous?.body ?? "");
  const [preview,setPreview] = useState(!!archive);
  const [done,setDone] = useState("");
  const [busy,setBusy] = useState(false);
  const [uncertain,setUncertain] = useState(false);
  const [error,setError] = useState("");
  const [discard,setDiscard] = useState(false);
  const closing = useRef<(()=>void)|null>(null);
  const request = useRef<string>(undefined);
  const lock = useRef(false);
  const notify = useNotify();
  const dirty = title.trim()!==(previous?.title ?? "") || body.trim()!==(previous?.body ?? "");
  const valid = dirty && !!title.trim() && !!body.trim() && !/[\r\n\t]/.test(title);
  const revise = () => {setError("");setPreview(false);request.current=undefined;};
  const save = async () => {
    if (lock.current || (!archive && !valid)) return;
    lock.current=true;setBusy(true);setError("");
    try {
      if (archive && previous) {
        await rpc("supervisor_archive_announcement",{p_team:team,p_revision:previous.id});
        changed();setDone("أُرشف الإعلان ولم يعد متاحاً للمسوّقات.");
      } else {
        request.current ??= randomUUID();
        const result = await rpc<{id:string;audience:number;retired:boolean}>("supervisor_post_announcement",{
          p_request:request.current,p_team:team,p_title:title.trim(),p_body:body.trim(),p_replaces:previous?.id??null,
        });
        changed(result.retired?undefined:result.id);
        setDone(result.retired ? "سُجّل النشر مسبقاً وتغيّرت النسخة لاحقاً." :
          `نُشر الإعلان في «${name}». عدد المستلمات ${result.audience}.`);
      }
      notify(true);
    } catch(e) {
      const unknown = !(e instanceof ServerError && e.definitive);
      setUncertain(unknown);
      setError(unknown?"تعذّر تأكيد النتيجة. أعيدي المحاولة بنفس الطلب، أو تحقّقي من اللوحة قبل النشر مجدداً.":message(e));
      notify(false);
    } finally {lock.current=false;setBusy(false);}
  };
  const step = done?"receipt":discard?"discard":archive?"archive":preview?"preview":"edit";
  return <Sheet title={done?"نتيجة الإعلان":discard?"تجاهل التعديلات؟":archive?"أرشفة الإعلان":preview?"معاينة الإعلان":previous?"تعديل الإعلان":"إعلان جديد"}
    closeRef={closing} onClose={close} busy={busy} focusKey={step} resetStepScroll
    holdClose={(via)=>{
      if (done || archive || uncertain) return false;
      if (discard) { setDiscard(false);return true; }
      if (preview && via==="back") {revise();return true;}
      if (dirty) { setDiscard(true);return true; }
      return false;
    }}
    footer={done ? <Button title="تم" onPress={()=>closing.current?.()} testID="board-done"/> :
      discard ? <Button title="متابعة الكتابة" onPress={()=>setDiscard(false)}/> :
      <Button title={archive?"تأكيد الأرشفة":!preview?"معاينة الإعلان":uncertain?"إعادة المحاولة":previous?"نشر التعديل":"نشر الإعلان"}
        variant={archive?"danger":"primary"} testID={archive?"board-archive":preview?"board-publish":"board-preview"}
        loadingIcon={<BrandLoading compact quiet size={18} label={archive?"جارٍ حفظ الإعلان":"جارٍ نشر الإعلان"}/>}
        loading={busy} send={!archive && preview} disabled={!archive && !valid} onPress={()=>preview?void save():setPreview(true)}/>}>
    <ScreenTransition kind={done?"pop":preview?"forward":"back"} transitionKey={step} initial={false} fill={false} style={{gap:space.md}}>
      {!!error && <Banner tone="danger" message={error} announce/>}
      {done ? <Banner tone="success" message={done} announce/> : discard ?
        <Button variant="danger" title="تجاهل والخروج" onPress={()=>closing.current?.()}/> :
        <>
          <Txt kind="small" tone="brand" style={{fontFamily:font.bold}}>{name}</Txt>
          {preview ? <>
            <ListCard>
              <Txt kind="heading">{maskAmounts(title.trim(),hidden)}</Txt>
              {!archive && <Txt>{maskAmounts(body.trim(),hidden)}</Txt>}
            </ListCard>
            <Txt kind="small" tone="soft">{archive?"سيتوقف عرض الإعلان ويُحفظ عدد القراءات في الأرشيف.":
              previous?"تستلم المسوّقات المفعّلات النسخة الجديدة. يُحتسب الاطّلاع عليها من الصفر.":
                "سيصل الإعلان إلى المسوّقات المفعّلات في هذا الفريق فقط، من دون إتاحة الرد."}</Txt>
            {!archive && !uncertain && <Button variant="ghost" icon={PenLine} title="تعديل النص" disabled={busy} onPress={revise}/>}
          </> : <>
            <Field label="عنوان الإعلان" testID="board-title" value={title} onChangeText={setTitle} maxLength={90}
              hint={title.length+" من 90"} error={/[\r\n\t]/.test(title)?"اختاري عنواناً من سطر واحد":undefined}/>
            <Field label="نص الإعلان" testID="board-body" value={body} onChangeText={setBody} multiline maxLength={1500}
              hint={body.length+" من 1500"} placeholder="اكتبي التفاصيل التي يحتاجها فريقكِ"/>
            <Txt kind="caption" tone="soft">جنّبي الإعلان بيانات الزبائن والأرقام الخاصة.</Txt>
          </>}
        </>}
    </ScreenTransition>
  </Sheet>;
}
