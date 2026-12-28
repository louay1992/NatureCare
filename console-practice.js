import {escapeHTML as E} from './console-model.js';
import {arabicError,arabicFailure} from './console-errors.js';
import {contact} from './console-contact.js';
export const roles={marketer:'مسوّقة',supervisor:'مشرفة فريق',manager:'مديرة مبيعات',deputy:'نائبة مديرة مبيعات',captain:'كابتن توصيل',admin:'إداري'};
export async function practice(input,token,send=(...a)=>fetch(...a)){
 if(globalThis.DELIVERY_CONFIG?.preview){
  if(input.action==='users')return {users:[]};
  if(input.action==='team-directory')return {accounts:[],teams:[]};
  throw Error('هذه معاينة مشتركة بحسابات مستقلة. يلزم استخدام قسمي المستخدمين والفرق والمسوّقات لإنشاء حسابات فيها.');
 }
 const headers={'content-type':'application/json'};if(token)headers.authorization='Bearer '+token;
 const response=await send('/api/training',{method:'POST',headers,body:JSON.stringify(input),cache:'no-store'}).catch(error=>{throw arabicFailure(error,'تعذّر الاتصال بمختبر الحسابات. يمكن إعادة المحاولة.');});
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw Object.assign(Error(arabicError(data.error,'تعذّر الاتصال بمختبر الحسابات. يمكن إعادة المحاولة.')),{status:response.status});
 return data;
}
export function practiceIntro(){
 return '<section class="panel settings-card"><h2>حسابات التدريب</h2><p>يلزم إنشاء حساب برقم موبايل وكلمة مرور، ثم تجربة التحقق والدخول من هاتف آخر. الطلبات هنا تدريبية.</p><div class="button-row"><button class="button primary" data-action="manage-practice">إدارة حسابات التجربة</button><a class="button secondary" href="/console/practice">دخول التجربة</a></div></section>';
}
export function accountForm(users){
 const options=(role)=>users.filter(u=>u.role===role&&u.active).map(u=>'<option value="'+E(u.id)+'">'+E(u.name)+' · '+E(u.phone)+'</option>').join('');
 return `<div class="sheet-body"><form id="practice-account"><div class="form-grid">
 <label class="field">الدور<select name="role">${Object.entries(roles).map(([v,l])=>'<option value="'+v+'">'+l+'</option>').join('')}</select></label>
 <label class="field">اسم التجربة<input name="name" required maxlength="80" autocomplete="off"></label>
 <label class="field">رقم الموبايل<input name="phone" required placeholder="09xxxxxxxx" type="tel" dir="ltr"></label>
 <label class="field">كلمة مرور تجريبية<input type="password" name="password" minlength="8" maxlength="128" required autocomplete="new-password"></label>
 <label class="field" data-team-field>المشرفة<select name="supervisor"><option value="">اختيار مشرفة</option>${options('supervisor')}</select></label>
</div>
 <p class="info-note">رمز التحقق لحسابات التدريب هو 246810.</p><button type="submit" class="button primary">إنشاء حساب تجريبي</button></form>
 <p id="practice-message" role="status"></p><div class="list">${users.map(u=>`<article class="list-row"><div class="grow"><b>${E(u.name)}</b><small> ${roles[u.role]} · ${contact(u.phone,u.name)} · ${!u.active?'موقوف':u.approved?'فعّال':'بانتظار المشرفة'}</small></div><button class="button secondary" data-toggle-practice="${E(u.id)}" data-active="${!u.active}">${u.active?'إيقاف':'تفعيل'}</button></article>`).join('')}</div></div>`;
}
