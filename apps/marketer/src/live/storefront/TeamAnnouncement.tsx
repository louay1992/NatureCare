import React, { useEffect, useRef, useState } from "react";
import { AppState, View } from "react-native";
import { CheckCheck, ChevronLeft, Megaphone } from "lucide-react-native";
import { ScreenTransition, SkeletonList } from "@naturecare/ui";
import { Banner, Button, Card, Txt } from "../../design/kit";
import { usePalette } from "../../design/Theme";
import { font, space } from "../../design/tokens";
import { rpc } from "../api";
import { dayTime } from "../supervisor/data";
import { useLoad } from "../supervisor/useLoad";
import { Sheet, rtlRow } from "./controls";
import { maskAmounts } from "./noticePresentation";

type NoticePost = {id:string; published:string; title:string; updated:boolean; body?:string; seen:boolean};

/** The team filter and the individual bell row share one read-only sheet. Opening
 * a list, receiving a push or bulk-reading the bell never acknowledges its body. */
export function TeamAnnouncement({initial,close,hidden}: {initial?:string;close:()=>void;hidden:boolean}) {
  const [detail,setDetail] = useState(initial);
  const [fromHistory,setFromHistory] = useState(!initial);
  const closing = useRef(false);
  const [listVersion,setListVersion] = useState(0);
  const [cursor,setCursor] = useState<string[]>([]);
  const before = cursor[cursor.length-1];
  const page = useLoad(()=>rpc<NoticePost[]>("team_announcement_page",{
    p_revision:detail??null,p_before:detail?null:(before??null),
  }),detail?"one:"+detail:"list:"+(before??""),listVersion);
  const post = detail ? page.data?.find(row=>row.id===detail) : undefined;
  const list = () => {setFromHistory(true);setDetail(undefined);setListVersion(v=>v+1);};
  const goBack = () => {
    if (detail && fromHistory) {list();return true;}
    if (!detail && cursor.length) {setCursor(old=>old.slice(0,-1));return true;}
    return false;
  };
  return <Sheet title={detail?"إعلان الفريق":"إعلانات الفريق"} onClose={close} resetStepScroll
    holdClose={via=>{
      if (via==="back" && goBack()) return true;
      // The sheet remains mounted for its exit animation. Cancel any pending receipt immediately.
      closing.current=true;
      return false;
    }} focusKey={detail??before??"latest"}
    footer={detail?<Button variant="secondary" title="كل إعلانات الفريق" onPress={list}/> : undefined}>
    {page.error ? <Banner tone="warning" message={page.error} action={{title:"إعادة المحاولة",onPress:page.reload}}/>
      : !page.data ? <SkeletonList count={2}/> :
        <ScreenTransition kind={detail?"forward":"back"} fill={false} transitionKey={detail??before??"latest"} style={{gap:space.md}}>
          {detail ? post?.body ? <ReadPost key={post.id} post={post} hidden={hidden} closing={closing}/> :
            <Banner tone="info" message="لم يعد الإعلان متاحاً. راجعي أحدث إعلانات فريقكِ."/> :
            <>
              <Txt kind="small" tone="soft">من مشرفة فريقكِ · للقراءة فقط</Txt>
              {!page.data.length && <Banner tone="info" message="لا إعلانات في هذه الصفحة."/>}
              {page.data.map(row=><Card key={row.id}>
                <Txt kind="small" tone={row.seen?"soft":"brand"}>{(row.seen?"قُرئ":row.updated?"معدّل":"جديد")+" · "+dayTime(row.published)}</Txt>
                <Txt style={{fontFamily:font.bold}}>{maskAmounts(row.title,hidden)}</Txt>
                <Button small title="فتح الإعلان" icon={ChevronLeft} variant="secondary" onPress={()=>setDetail(row.id)}/>
              </Card>)}
              {!!before && <Button variant="ghost" title="إعلانات أحدث" onPress={goBack}/>}
              {page.data.length===15 && <Button variant="ghost" title="إعلانات أقدم"
                onPress={()=>setCursor(old=>[...old,page.data![page.data!.length-1].id])}/>}
            </>}
        </ScreenTransition>}
  </Sheet>;
}

/** Send a receipt only after the actual version has rendered in the foreground.
 * Leaving the sheet early, switching apps or a failed fetch does not count. */
function ReadPost({post,hidden,closing}:{post:NoticePost;hidden:boolean;closing:React.RefObject<boolean>}) {
  const colors = usePalette();
  const [visible,setVisible] = useState(false);
  const [state,setState] = useState<"ready"|"done"|"error">(post.seen?"done":"ready");
  const [foreground,setForeground] = useState(AppState.currentState==="active");
  const busy = useRef(false);
  useEffect(()=>{
    const sub=AppState.addEventListener("change",s=>setForeground(s==="active"));
    return ()=>sub.remove();
  },[]);
  useEffect(()=>{
    if (!visible || !foreground || state!=="ready") return;
    const timer=setTimeout(()=>{
      if (busy.current || closing.current || AppState.currentState!=="active") return;
      busy.current=true;
      void rpc("team_announcement_read",{p_revision:post.id}).then(()=>setState("done"),()=>setState("error"))
        .finally(()=>{busy.current=false;});
    },650);
    return ()=>clearTimeout(timer);
  },[visible,foreground,state,post.id,closing]);
  return <View style={{gap:space.md}} testID="board-announcement">
    <View style={[rtlRow,{gap:space.sm}]}>
      <Megaphone size={24} color={colors.brand} aria-hidden/>
      <Txt kind="small" tone="soft" style={{flex:1}}>{(post.updated?"معدّل · ":"")+dayTime(post.published)}</Txt>
    </View>
    <Card>
      <Txt kind="heading" accessibilityRole="header">{maskAmounts(post.title,hidden)}</Txt>
      <View onLayout={e=>setVisible(e.nativeEvent.layout.height>0)}><Txt>{maskAmounts(post.body??"",hidden)}</Txt></View>
    </Card>
    {state==="error"?<Banner tone="warning" message="تعذّر تسجيل الاطّلاع على الإعلان."
      action={{title:"إعادة المحاولة",onPress:()=>setState("ready")}}/> :
      <ScreenTransition kind="fade" transitionKey={state} fill={false} style={[rtlRow,{gap:space.xs}]}>
        {state==="done" && <CheckCheck size={18} color={colors.brand} aria-hidden/>}
        <Txt tone="soft" kind="caption" style={{flex:1}}>{state==="done"?"سُجّل اطّلاعكِ · للقراءة فقط":"يظهر للمشرفة عدد من فتحن الإعلان."}</Txt>
      </ScreenTransition>}
  </View>;
}
