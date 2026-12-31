import type { DrawState } from "./drawApi";
export type ActivityKey="draw"|"wheel"|"month";
export type ActivityLink={activity:ActivityKey; campaign:string; ticket?:string; history?:boolean};
export type Summary = NonNullable<DrawState["activities"]>;
export function activityLink(notice:{plus_activity?:string|null;plus_campaign?:string|null}):ActivityLink|null {
 const {plus_activity:activity,plus_campaign:campaign}=notice;
 return (activity==="draw"||activity==="month"||activity==="wheel")&&campaign&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(campaign)?{activity,campaign}:null;
}
export function activityRow(state:DrawState|undefined){
 const a=state?.activities;
 return {draw:!!state?.active&&!!state.id&&!!state.cfg&&state.phase!=="away"&&state.phase!=="paused"&&state.phase!=="scheduled",
  wheel:!!a?.wheel,month:!!a?.month};
}
export function monthProgress(a?:Summary){
 return a&&a.monthDone!=null&&a.monthTotal!=null&&a.monthTotal>0?`${a.monthDone} من ${a.monthTotal}`:"زهرة الشهر";
}
