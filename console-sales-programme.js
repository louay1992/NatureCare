import { escapeHTML as E } from "./console-model.js";
import { sheetHead } from "./console-forms.js";
import { badge } from "./console-views.js";

const localDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Damascus", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
});
export function damascusInput(value) {
  return value && Number.isFinite(Date.parse(value)) ? localDate.format(new Date(value)).replace(" ", "T") : "";
}
export function damascusTime(value) {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw Error("أدخل تاريخاً ووقتاً صالحين.");
  const asUtc = new Date(value + ":00Z");
  const offset = Date.parse(damascusInput(asUtc.toISOString()) + ":00Z") - asUtc.getTime();
  const date = new Date(asUtc.getTime() - offset);
  if (damascusInput(date.toISOString()) !== value) throw Error("التوقيت المحدد غير متاح في دمشق.");
  return date.toISOString();
}

const option = (value, label, selected) => `<option value="${E(value)}"${value === selected ? " selected" : ""}>${E(label)}</option>`;
const text = (name, label, value = "", attrs = "required") =>
  `<label class="field"><span>${E(label)}</span><input name="${name}" value="${E(value)}" ${attrs}></label>`;
const choice = (name, label, items, current = "") =>
  `<label class="field"><span>${E(label)}</span><select name="${name}">${items.map(([value,title]) => option(value,title,current)).join("")}</select></label>`;
const check = (name, label, enabled) => `<label class="check-field"><input name="${name}" type="checkbox"${enabled ? " checked" : ""}> ${E(label)}</label>`;
const time = (name, label, value, required = false) =>
  text(name,label,damascusInput(value),`type="datetime-local"${required ? " required" : ""}`);
const save = (label) => `<div class="button-row wide"><button type="submit" class="button primary">${E(label)}</button></div>`;

export function manageSalesProgramme({ sheet, backend, data, show, setDirty, setBusy }) {
  const heading = sheetHead("برامج المسوّقات", "النقاط وعروض الاستبدال وأهداف المبيعات وإصدارات الأجهزة");
  const controller = new AbortController();
  const { signal } = controller;
  let programme, settings, rewards = [], goals = [], cardRows = [];
  let tab = "rewards", reward = { id: crypto.randomUUID() }, goal = { id: crypto.randomUUID() }, deviceFilter = "";
  let saving = false;
  const tabs = { rewards: "عروض النقاط", goals: "الأهداف", claims: "طلبات الجوائز", cards: "الإعلانات", devices: "الأجهزة" };
  const products = [["", "—"], ...data.products.filter((p) => p.active !== false).map((p) => [p.id,p.name])];
  const teams = [["", "كل الفرق"], ...(data.teams ?? []).filter((team) => team.active !== false).map((team) => [team.id,team.name])];
  show(heading + '<div class="sheet-body"><p role="status">جارٍ تحميل البرنامج…</p></div>');
  sheet.addEventListener("close", () => controller.abort(), { once: true, signal });
  const active = () => !signal.aborted && sheet.open;
  const rows = (list, row) => list.length ? list.map(row).join("") : "<p>لا توجد سجلات في هذا العرض.</p>";

  function render(message = "", error = false) {
    if (!active()) return;
    const navigator = Object.entries(tabs).map(([id,label]) => `<button class="button ${id===tab ? "primary" : "secondary"}" type="button"
      data-programme-tab="${id}" aria-pressed="${id===tab}">${E(label)}</button>`).join("");
    let body;
    if (tab === "rewards") {
      body = `<section class="detail-block"><h3>صلاحية النقاط الجديدة</h3>
        <form data-programme-form="settings" class="form-grid">
        ${text("days","عدد أيام الصلاحية",settings[0]?.validity_days ?? "",'type="number" min="1" max="1825"')}
        ${save("حفظ الصلاحية")}</form></section>
        <section class="detail-block"><h3>العروض</h3>
        <button type="button" class="button secondary" data-new-programme="reward">عرض جديد</button>
        ${rows(rewards, (item)=>`<div class="list-row"><div class="grow"><strong>${E(item.name)}</strong><small>${E(item.points)} نقطة · ${E(item.quantity)} متاح للجوائز</small></div>
          ${badge(item.active ? "مفعّل" : "مسودة",item.active ? "green" : "gray")}
          <button class="button secondary" type="button" data-reward-edit="${E(item.id)}">تعديل</button></div>`)}
        <form data-programme-form="reward" class="form-grid">
        ${text("name","اسم العرض",reward.name ?? "",'required maxlength="120"')}
        ${choice("kind","نوع الجائزة",[["cash","رصيد مالي"],["product","منتج"],["gift","هدية أو خدمة"]],reward.kind ?? "cash")}
        ${text("description","الوصف",reward.description ?? "",'maxlength="600"')}
        ${text("points","تكلفة النقاط",reward.points ?? "",'required type="number" min="1"')}
        ${text("cash","مبلغ جائزة الرصيد (ل.س)",reward.cash ?? 0,'type="number" min="0" step="0.01"')}
        ${choice("product_id","منتج الجائزة",products,reward.product_id ?? "")}
        ${text("quantity","كمية الجوائز المخصصة",reward.quantity ?? 0,'required type="number" min="0"')}
        ${time("starts_at","البداية بتوقيت دمشق",reward.starts_at)}
        ${time("ends_at","النهاية بتوقيت دمشق",reward.ends_at)}
        ${check("active","إتاحة العرض",reward.active)}
        ${save("حفظ عرض الاستبدال")}</form></section>`;
    } else if (tab === "goals") {
      body = `<section class="detail-block"><h3>أهداف المبيعات</h3>
        <button type="button" class="button secondary" data-new-programme="goal">هدف جديد</button>
        ${rows(goals, (item)=>`<div class="list-row"><div class="grow"><strong>${E(item.title)}</strong><small>${E(item.target)} قطعة · ${E(damascusInput(item.ends_at))}</small></div>
          ${badge(item.active ? "مفعّل" : "مسودة",item.active ? "green" : "gray")}
          <button class="button secondary" type="button" data-goal-edit="${E(item.id)}">تعديل</button></div>`)}
        <form data-programme-form="goal" class="form-grid">
        ${text("title","اسم الهدف",goal.title ?? "",'required maxlength="120"')}
        ${text("reward","الجائزة وشروطها",goal.reward ?? "",'required maxlength="240"')}
        ${choice("team_id","الفريق",teams,goal.team_id ?? "")}
        ${choice("product_id","المنتج (اختياري)",products,goal.product_id ?? "")}
        ${text("target","عدد القطع المطلوب تسليمها",goal.target ?? "",'required type="number" min="1"')}
        ${time("starts_at","البداية بتوقيت دمشق",goal.starts_at,true)}
        ${time("ends_at","النهاية بتوقيت دمشق",goal.ends_at,true)}
        ${check("active","إتاحة الهدف",goal.active)}
        ${save("حفظ الهدف")}</form></section>`;
    } else if (tab === "claims") {
      const states = {pending:"قيد التنفيذ",fulfilled:"تم التسليم",rejected:"أُلغي"};
      body = `<section class="detail-block"><h3>طلبات الاستبدال</h3>${rows(programme.claims, (claim)=>`
        <div class="list-row"><div class="grow"><strong>${E(claim.reward_name)} · ${E(claim.marketer)}</strong><small>${E(claim.cost)} نقطة ${claim.product ? " · "+E(claim.product) : ""}</small></div>
         ${badge(states[claim.state] ?? claim.state,"gray")}</div>
        ${claim.state==="pending" ? `<form data-programme-form="claim" data-claim="${E(claim.id)}" class="form-grid">
          ${text("note","ملاحظة التسليم أو الرفض", "",'maxlength="300"')}
          <div class="button-row wide"><button type="submit" class="button primary" value="yes">تم تسليم الجائزة</button><button type="submit" class="button danger" value="no">رفض وإرجاع النقاط</button></div>
         </form>` : ""}`)} </section>`;
    } else if (tab === "cards") {
      body = `<section class="detail-block"><h3>أداء إعلانات الرئيسية</h3>${rows(cardRows,(card)=>{
        const count=programme.cards.find((item)=>item.card_id===card.id);
        return `<div class="list-row"><div class="grow"><strong>${E(card.name)}</strong><small>${E(damascusInput(card.starts_at) || "دون بداية محددة")} · ${E(damascusInput(card.ends_at) || "دون نهاية محددة")}</small></div>
        <span>${E(count?.opens ?? 0)} فتح · ${E(count?.clicks ?? 0)} نقرة</span></div>`;
      })}</section>`;
    } else {
      const devices = programme.devices.filter((device)=>!deviceFilter || (deviceFilter === "manual" ? device.version === "1.1.0" : !device.version));
      body = `<section class="detail-block"><h3>آخر بلاغ لكل جهاز</h3>
        ${choice("device_filter","تصفية الأجهزة",[["","كل الأجهزة"],["manual","يحتاج تثبيتاً يدوياً"],["unknown","الإصدار غير معروف"]],deviceFilter)}
        ${rows(devices,(item)=>`<div class="list-row"><div class="grow"><strong>${E(item.marketer)}</strong><small>${item.seen_at ? E(damascusInput(item.seen_at)) : "لم يصل بلاغ بعد"}</small></div>
        <span>${item.version ? E(item.version) + " · " + E(item.build) : "الإصدار غير معروف"}</span></div>`)}
      </section>`;
    }
    sheet.innerHTML = heading + `<div class="sheet-body"><div class="button-row">${navigator}</div>
      <p role="${error ? "alert" : "status"}">${E(message)}</p>${body}</div>`;
  }

  async function reload() {
    [programme,settings,rewards,goals,cardRows] = await Promise.all([
      backend.rpc("admin_marketer_programme"), backend.read("marketer_programme_settings"),
      backend.read("marketer_rewards"), backend.read("marketer_sales_goals"), backend.read("marketer_home_cards"),
    ]);
  }
  function problem(error) {
    if (active()) sheet.innerHTML = heading + `<div class="sheet-body"><p role="alert">${E(error.message || "تعذّر تحميل البرنامج.")}</p></div>`;
  }
  void reload().then(()=>render()).catch(problem);

  sheet.addEventListener("click",(event)=>{
    const button=event.target.closest("[data-programme-tab], [data-goal-edit], [data-reward-edit], [data-new-programme]");
    if (!button || saving) return;
    if (button.dataset.programmeTab) tab=button.dataset.programmeTab;
    if (button.dataset.goalEdit) goal=goals.find((item)=>item.id===button.dataset.goalEdit) ?? goal;
    if (button.dataset.rewardEdit) reward=rewards.find((item)=>item.id===button.dataset.rewardEdit) ?? reward;
    if (button.dataset.newProgramme === "goal") goal={id:crypto.randomUUID()};
    if (button.dataset.newProgramme === "reward") reward={id:crypto.randomUUID()};
    setDirty(false);
    render();
  },{signal});
  sheet.addEventListener("input",(event)=>{if(event.target.closest("form[data-programme-form]"))setDirty(true);},{signal});
  sheet.addEventListener("change",(event)=>{
    if (event.target.name === "device_filter") {deviceFilter=event.target.value;render();}
  },{signal});
  sheet.addEventListener("submit",async(event)=>{
    const form=event.target, kind=form.dataset.programmeForm;
    if (!kind) return;
    event.preventDefault();
    if(saving)return;
    const fields=new FormData(form);
    const value=(name)=>String(fields.get(name) ?? "").trim();
    const dates=()=>({starts_at:damascusTime(value("starts_at")),ends_at:damascusTime(value("ends_at"))});
    const submit=event.submitter;
    saving=true;setBusy(true);if(submit)submit.disabled=true;
    try{
      if(kind==="claim"){
        await backend.rpc("admin_marketer_reward_decision",{p_claim:form.dataset.claim,p_accept:submit?.value==="yes",p_note:value("note")});
      } else {
        let table,row;
        if(kind==="reward"){
          table="marketer_rewards";const type=value("kind");
          row={id:reward.id,kind:type,name:value("name"),description:value("description"),points:Number(value("points")),
            cash:type==="cash"?Number(value("cash")):0,product_id:type==="product"?value("product_id")||null:null,
            quantity:Number(value("quantity")),active:fields.has("active"),...dates()};
        }else if(kind==="goal"){
          table="marketer_sales_goals";row={id:goal.id,title:value("title"),reward:value("reward"),team_id:value("team_id")||null,
            product_id:value("product_id")||null,target:Number(value("target")),active:fields.has("active"),...dates()};
        }else{
          table="marketer_programme_settings";row={id:true,validity_days:value("days")?Number(value("days")):null};
        }
        const response=await backend.client.from(table).upsert(row,{onConflict:"id"});
        if(response.error)throw Error(response.error.message||"تعذّر حفظ السجل.");
        if(kind==="reward")reward=row;
        if(kind==="goal")goal=row;
      }
      await reload();
      setDirty(false);
      render("تم حفظ العملية.");
    }catch(error){
      if(active()){
        let alert=form.querySelector("[data-programme-error]");
        if(!alert){alert=document.createElement("p");alert.dataset.programmeError="";alert.setAttribute("role","alert");form.prepend(alert);}
        alert.textContent=error.message || "تعذّر حفظ العملية.";
      }
    }finally{saving=false;if(active())setBusy(false);if(submit)submit.disabled=false;}
  },{signal});
}
