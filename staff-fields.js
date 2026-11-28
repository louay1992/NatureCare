import {escapeHTML as E} from './console-model.js';

export const staffRoles = {captain:'كابتن توصيل', marketer:'مسوّقة', supervisor:'مشرفة فريق', manager:'مديرة مبيعات', deputy:'نائبة مديرة مبيعات'};
export function localPhone(input) {
  const digits = String(input).trim().replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/[ ()-]/g,'');
  return digits.replace(/^(?:\+963|00963|963|(?=9\d{8}$))/, '0');
}
const options = rows => rows.map(r=>`<option value="${E(r.id)}">${E(r.name)}</option>`).join('');
const select = (name,label,rows,hint,required=true) => `<label class="field"><span>${label}</span><select name="${name}" ${required?'required':''}><option value="">${hint}</option>${options(rows)}</select></label>`;
export function staffRoleFields(role,d) {
  let fields = '';
  if (['marketer','supervisor','captain'].includes(role)) fields += select('province_id','المحافظة',d.provinces.filter(x=>x.active),'اختر المحافظة');
  if (role==='marketer') fields += select('team_id','الفريق (اختياري)',d.teams.filter(t=>t.active),'تحديد لاحقاً',false);
  if (role==='captain') fields += select('warehouse_id','المستودع',d.warehouses,'اختر المستودع')+'<fieldset class="wide" id="staff-areas"><legend>مناطق التوصيل</legend><p>اختر المحافظة لعرض مناطقها.</p></fieldset>';
  if (role==='supervisor') fields += select('team_id','الفريق',d.teams.filter(t=>t.active),'إنشاء فريق مع الحساب',false)+
    '<div class="wide form-grid" id="staff-team">'+supervisorTeamFields(null,d)+'</div>'+
    `<label class="field"><span>نسبة ربح المشرفة الابتدائية (%)</span><input name="margin" type="number" step="0.01" min="${E(d.settings?.supervisor_min??0)}" max="${E(d.settings?.supervisor_max??1000)}" required></label>`+
    (!d.settings?'<p class="info-note wide">حدّد حدود ربح المشرفة في قواعد النظام قبل إنشاء الحساب.</p>':'');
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
