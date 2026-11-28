import {escapeHTML as E} from './console-model.js';

export const staffRoles = {captain:'كابتن توصيل', marketer:'مسوّقة', supervisor:'مشرفة فريق', manager:'مديرة مبيعات', deputy:'نائبة مديرة مبيعات'};
export function localPhone(input) {
  const digits = String(input).trim().replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/[ ()-]/g,'');
  return digits.replace(/^(?:\+963|00963|963|(?=9\d{8}$))/, '0');
}
const options = rows => rows.map(r=>`<option value="${E(r.id)}">${E(r.name)}</option>`).join('');
const select = (name,label,rows,hint,required=true) => `<label class="field"><span>${label}</span><select name="${name}" ${required?'required':''}><option value="">${hint}</option>${options(rows)}</select></label>`;
function staffTeamOptions(d) {
  const live=(d.teamDirectories?.live?.teams || d.teams).filter(t=>t.active);
  const training=(d.teamDirectories?.practice?.teams || []).filter(t=>t.active);
  return [...live.map(t=>({id:t.id,name:t.name+' · تشغيل'})),
    ...training.map(t=>({id:'practice:'+t.id,name:t.name+' · تدريب'}))];
}
export function syncStaffTeam(form,d) {
  const selected=form.elements.team_id?.value||'';
  const training=selected.startsWith('practice:');
  const province=form.elements.province_id;
  if(province&&province.dataset.training!==String(training)){
    const prior=province.value;
    const configured=d.provinces.filter(p=>p.active);
    const provinces=training&&!configured.length?['دمشق','ريف دمشق','حلب','حمص','حماة','اللاذقية','طرطوس','إدلب','درعا','السويداء','القنيطرة','دير الزور','الحسكة','الرقة'].map(name=>({id:name,name})):configured;
    province.innerHTML='<option value="">اختر المحافظة</option>'+options(provinces);
    province.dataset.training=String(training);
    if(provinces.some(p=>p.id===prior))province.value=prior;
  }
  const role=form.elements.role.value;
  const dir=d.teamDirectories?.practice;
  const team=training?dir?.teams.find(t=>'practice:'+t.id===selected):d.teams.find(t=>t.id===selected);
  const extra=form.querySelector('#training-team-fields');
  if(extra){
    let html='';
    if(training&&team){
      html='<p class="info-note wide">هذا حساب تدريب. استخدم رقماً تجريبياً من عشر خانات يبدأ بـ000. الدخول من صفحة التدريب.</p>';
      if(role==='marketer')html+=select('captain','كابتن التجربة',dir.accounts.filter(a=>a.role==='captain'),'اختر كابتن التجربة');
      if(role==='supervisor'){
        const old=dir.accounts.find(a=>a.id===team.supervisor_id);
        html+=`<label class="check-field"><input type="checkbox" required name="previous_supervisor" value="${E(team.supervisor_id)}">تأكيد نقل إشراف الفريق من ${E(old?.name||'المشرفة الحالية')} إلى مشرفة التدريب الجديدة</label>`;
      }
    }
    extra.innerHTML=html;
  }
  const teamBox=form.querySelector('#staff-team');
  if(teamBox)teamBox.innerHTML=training?'':supervisorTeamFields(team,d);
  form.elements.phone.placeholder=training?'0000000001':'09xxxxxxxx';
  form.elements.password.maxLength=training?128:200;
  form.elements.name.maxLength=training?80:120;
  if(form.elements.margin){
    form.elements.margin.min=training?0:(d.settings?.supervisor_min??0);
    form.elements.margin.max=training?1000:(d.settings?.supervisor_max??1000);
    const hint=form.querySelector('[data-live-margin-note]');if(hint)hint.hidden=training;
  }
}
export function staffRoleFields(role,d) {
  let fields = '';
  if (['marketer','supervisor','captain'].includes(role)) fields += select('province_id','المحافظة',d.provinces.filter(x=>x.active),'اختر المحافظة');
  if (role==='marketer') fields += select('team_id','الفريق (اختياري)',staffTeamOptions(d),'تحديد لاحقاً',false);
  if (role==='captain') fields += select('warehouse_id','المستودع',d.warehouses,'اختر المستودع')+'<fieldset class="wide" id="staff-areas"><legend>مناطق التوصيل</legend><p>اختر المحافظة لعرض مناطقها.</p></fieldset>';
  if (role==='supervisor') fields += select('team_id','الفريق',staffTeamOptions(d),'إنشاء فريق مع الحساب',false)+
    '<div class="wide form-grid" id="staff-team">'+supervisorTeamFields(null,d)+'</div>'+
    `<label class="field"><span>نسبة ربح المشرفة الابتدائية (%)</span><input name="margin" type="number" step="0.01" min="${E(d.settings?.supervisor_min??0)}" max="${E(d.settings?.supervisor_max??1000)}" required></label>`+
    (!d.settings?'<p class="info-note wide" data-live-margin-note>حدّد حدود ربح المشرفة في قواعد النظام قبل إنشاء الحساب.</p>':'');
  if(role==='marketer'||role==='supervisor')fields+='<div id="training-team-fields" class="wide form-grid"></div>';
  return fields;
}
export function supervisorTeamFields(team,d) {
  if (!team) return '<label class="field">اسم الفريق الجديد<input name="team_name" maxlength="120" required></label><label class="field">كود انضمام المسوّقات<input name="team_code" dir="ltr" pattern="[A-Za-z0-9]{6,24}" title="من 6 إلى 24 حرفاً إنكليزياً أو رقماً" required></label>'+select('manager_id','مديرة المبيعات',(d.leaders||[]).filter(a=>a.role==='manager'),'اختر حساب المديرة')+select('deputy_id','نائبة مديرة المبيعات (اختياري)',(d.leaders||[]).filter(a=>a.role==='deputy'),'بدون نائبة',false);
  if (!team.supervisor_email) return '';
  return `<label class="check-field"><input type="checkbox" required name="previous" value="${E(team.supervisor_email)}">نقل إشراف هذا الفريق من ${E(team.supervisor_email)} إلى الحساب الجديد</label>`;
}
export function areaFields(province,d) {
  const rows=d.areas.filter(a=>a.active && a.province_id===province);
  return '<legend>مناطق التوصيل</legend>'+(!province?'<p>اختر المحافظة أولاً.</p>':
    (rows.length?'<label class="check-field"><input type="checkbox" data-select-areas>تحديد كل مناطق المحافظة</label>':'<p>لا توجد مناطق فعالة في هذه المحافظة.</p>')+
    rows.map(a=>`<label class="check-field"><input type="checkbox" name="areas" value="${E(a.id)}" data-previous="${E(a.captain_id||'')}">${E(a.name)}${a.captain_id?' · مسندة إلى '+E(d.captains.find(c=>c.id===a.captain_id)?.name||'كابتن آخر'):''}</label>`).join('')+
    '<label class="check-field" data-transfer-label hidden><input type="checkbox" name="transfer">تأكيد نقل المناطق المحددة من كباتنها الحاليين للطلبات الجديدة</label>');
}
export function newStaffForm(d) {
  return select('role','نوع الحساب',Object.entries(staffRoles).map(([id,name])=>({id,name})),'اختر نوع الحساب')+
    '<label class="field">الاسم<input name="name" required maxlength="120" autocomplete="off"></label>'+
    '<label class="field">رقم الموبايل<input name="phone" type="tel" dir="ltr" required autocomplete="off" placeholder="09xxxxxxxx"></label>'+
    '<label class="field">كلمة مرور الدخول<input name="password" type="password" dir="ltr" required minlength="8" maxlength="200" autocomplete="new-password"></label>'+
    '<div id="staff-role-fields" class="wide form-grid"></div>';
}
export function marketerTeamSelect(d) {return select('team_id','فريق المسوّقة',d.teams.filter(t=>t.active),'اختر الفريق');}
