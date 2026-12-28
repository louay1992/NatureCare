// Every server call of «طلبات المشرفات والتعيينات» and of the teams under review, in one place, for its page (console-leadership.js)
// and for the decisions that follow one another (console-decisions.js).
export function leadershipApi(backend){
 const rpc=(name,args)=>backend.rpc(name,args);
 return {
  summary:()=>rpc('admin_leadership_summary'),
  applications:status=>rpc('admin_supervisor_applications',{p_status:status==='all'?null:status}),
  decide:(id,key,approve,data)=>rpc('admin_supervisor_application_decide',{p_id:id,p_key:key,p_approve:approve,p_data:data}),
  escalations:status=>rpc('admin_supervisor_escalations',{p_status:status}),
  reply:(id,note)=>rpc('admin_supervisor_escalation_close',{p_id:id,p_note:note}),
  assignments:()=>rpc('admin_leader_assignments'),
  saveAssignment:(id,data)=>rpc('admin_leader_assignment_save',{p_id:id,p_data:data}),
  stopAssignment:id=>rpc('admin_leader_assignment_stop',{p_id:id}),
  checkCode:(kind,value,ref)=>rpc('admin_leadership_code_check',{p_kind:kind,p_code:value,p_ref:ref||null}),
  teamRequests:status=>rpc('admin_team_requests',{p_status:status==='all'?null:status}),
  decideTeam:(id,key,approve,note)=>rpc('admin_team_request_decide',{p_id:id,p_key:key,p_approve:approve,p_note:note||null}),
 };
}
