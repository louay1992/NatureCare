import { escapeHTML as E } from "./console-model.js";
import { sheetHead } from "./console-forms.js";
import { badge } from "./console-views.js";
import { createGoalWizard, voucherLabel, METRICS } from "./console-goal-wizard.js";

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
  `<label class="field"><span>${E(label)}</span><select name="${name}" aria-label="${E(label)}">${items.map(([value,title]) => option(value,title,current)).join("")}</select></label>`;
const check = (name, label, enabled) => `<label class="check-field"><input name="${name}" type="checkbox"${enabled ? " checked" : ""}> ${E(label)}</label>`;
const time = (name, label, value, required = false) =>
  text(name,label,damascusInput(value),`type="datetime-local"${required ? " required" : ""}`);
const save = (label) => `<div class="button-row wide"><button type="submit" class="button primary">${E(label)}</button></div>`;

export function manageSalesProgramme({ sheet, backend, data, show, setDirty, setBusy, start = "" }) {
  const heading = sheetHead("نادي NatureCare", "الجوائز والإنجاز والحملات وتسليم مكافآت المسوّقات");
  const controller = new AbortController();
  const { signal } = controller;
  let programme, settings, rewards = [], goals = [], cardRows = [];
  let tab = "rewards", reward = { id: crypto.randomUUID() }, goal = { id: crypto.randomUUID() }, deviceFilter = "";
  let saving=false,tiers=[],campaigns=[],campaign={id:crypto.randomUUID()},wizard=null;
  const tabs = {overview:"مؤشرات النادي",tiers:"المستويات",campaigns:"حملات النقاط", rewards: "عروض النقاط", goals: "الأهداف", claims: "طلبات الجوائز", cards: "الإعلانات", devices: "الأجهزة" };
  const captains=[["","اختاري الكابتن"],...(data.captains??[]).filter(c=>c.active!==false).map(c=>[c.id,c.name])];
  const collections=[["","—"]];
  const products = [["", "—"], ...data.products.filter((p) => p.active !== false).map((p) => [p.id,p.name])];
  const teams = [["", "كل الفرق"], ...(data.teams ?? []).filter((team) => team.active !== false).map((team) => [team.id,team.name])];
  if (start === "goal-wizard") tab = "goals";
  show(heading + '<div class="sheet-body"><p role="status">جارٍ تحميل البرنامج…</p></div>');
  sheet.addEventListener("close", () => controller.abort(), { once: true, signal });
  const active = () => !signal.aborted && sheet.open;
  const rows = (list, row) => list.length ? list.map(row).join("") : "<p>لا توجد سجلات في هذا العرض.</p>";

  function render(message = "", error = false) {
    if (!active()) return;
    const navigator = Object.entries(tabs).map(([id,label]) => `<button class="button ${id===tab ? "primary" : "secondary"}" type="button"
      data-programme-tab="${id}" aria-pressed="${id===tab}">${E(label)}</button>`).join("");
    let body;
    if(tab==="overview"){
      const m=programme.metrics??{};
      body=`<section class="detail-block"><h3>أثر برنامج المكافآت</h3><div class="form-grid">${Object.entries({earned:"النقاط المكتسبة",available:"النقاط المتاحة",reserved:"المحجوزة",redeemed:"المستبدلة",cost:"تكلفة الجوائز المسلّمة (ل.س)",late:"طلبات تجاوزت ٣ أيام"}).map(([key,title])=>`<div class="detail-block"><small>${E(title)}</small><h3>${E(m[key]??"—")}</h3></div>`).join("")}</div></section>`;
    }else if(tab==="tiers"){
      body=`<section class="detail-block"><h3>مستويات التقدير</h3><p>الاستبدال لا يخفض المستوى. المعيار صافي الاكتساب والمرتجعات ضمن الفترة؛ المستوى لا يمنح صلاحية إدارية.</p><form data-programme-form="level_settings" class="form-grid">${text("level_days","فترة احتساب الإنجاز بالأيام",settings[0]?.level_days??30,'required type="number" min="7" max="366"')}${save("حفظ فترة المستوى")}</form>${tiers.map(t=>`<form data-programme-form="tier" data-tier="${E(t.id)}" class="form-grid detail-block">${text("title","اسم المستوى",t.title)}${text("threshold","صافي النقاط المطلوبة",t.threshold,`required type="number" min="0" ${t.id===1?"readonly":""}`)}${text("benefits","مزايا المستوى المعلنة",t.benefits,'maxlength="600"')}${save("حفظ المستوى")}</form>`).join("")}</section>`;
    }else if(tab==="campaigns"){
      body=`<section class="detail-block"><h3>حملات نقاط المنتجات والمجموعات</h3><p>تثبت النقاط الإضافية على بنود الطلب وقت الإنشاء، ولا يتغير القديم بتعديل الحملة.</p><button class="button secondary" data-new-programme="campaign" type="button">حملة جديدة</button>${rows(campaigns,c=>`<div class="list-row"><div class="grow"><strong>${E(c.title)}</strong><small>+${E(c.extra_points)} نقطة لكل قطعة · ${E(damascusInput(c.ends_at))}</small></div><button class="button secondary" data-campaign-edit="${E(c.id)}" type="button">تعديل</button></div>`)}<form data-programme-form="campaign" class="form-grid">${text("title","اسم الحملة",campaign.title??"")}${choice("product_id","منتج محدد",products,campaign.product_id??"")}${choice("collection_id","أو مجموعة محددة",collections,campaign.collection_id??"")}${choice("team_id","جمهور الحملة",teams,campaign.team_id??"")}${text("extra_points","نقاط إضافية لكل قطعة",campaign.extra_points??1,'required type="number" min="1" max="100000"')}${time("starts_at","البداية بتوقيت دمشق",campaign.starts_at,true)}${time("ends_at","النهاية بتوقيت دمشق",campaign.ends_at,true)}${check("active","تفعيل الحملة",campaign.active)}${save("حفظ الحملة")}</form></section>`;
    }else if (tab === "rewards") {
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
        ${text("image_url","رابط صورة الجائزة",reward.image_url??"",'type="url" pattern="https://.*"')}
        ${choice("category","قسم المتجر",[["product","منتجات NatureCare"],["sales","أدوات البيع"],["cash","رصيد مالي"],["gift","هدايا وخدمات"]],reward.category??"gift")}
        ${text("terms","شروط الاستبدال",reward.terms??"",'maxlength="1000"')}
        ${text("delivery_method","طريقة الاستلام (دون أجرة إضافية)",reward.delivery_method??"تنسيق الاستلام دون أجرة إضافية",'required maxlength="240"')}
        ${text("company_cost","تكلفة الهدية على الشركة (ل.س)",reward.company_cost??0,'type="number" min="0" step="0.01"')}
        ${text("description","الوصف",reward.description ?? "",'maxlength="600"')}
        ${text("points","تكلفة النقاط",reward.points ?? "",'required type="number" min="1"')}
        ${text("cash","مبلغ جائزة الرصيد (ل.س)",reward.cash ?? 0,'type="number" min="0" step="0.01"')}
        ${choice("product_id","منتج الجائزة",products,reward.product_id ?? "")}
        ${text("quantity","كمية الجوائز المخصصة",reward.quantity ?? 0,'required type="number" min="0"')}
        ${time("starts_at","البداية بتوقيت دمشق",reward.starts_at)}
        ${time("ends_at","النهاية بتوقيت دمشق",reward.ends_at)}
        ${check("active","إتاحة العرض",reward.active)}
        ${save("حفظ عرض الاستبدال")}</form></section>`;
    } else if (tab === "goals" && wizard) {
      body = `<section class="detail-block goal-wizard-block"><div class="goal-summary-head"><h3>${E(goal.title ? "تعديل الهدف" : "هدف جديد")}</h3></div><div class="goal-wizard-host" data-goal-wizard-host></div></section>`;
    } else if (tab === "goals") {
      const vm = programme.voucher_metrics;
      body = `<section class="detail-block goal-rows"><div class="goal-summary-head"><h3>أهداف المبيعات</h3>
        <button type="button" class="button primary" data-new-programme="goal">هدف جديد</button></div>
        ${rows(goals, (item)=>`<div class="list-row"><div class="grow"><strong>${E(item.title)}</strong><small>${E(item.target)} · ${E(METRICS[item.metric ?? "units"]?.[0] ?? "")} · حتى ${E(damascusInput(item.ends_at).replace("T"," "))}</small>${item.voucher_kind ? `<small class="goal-voucher-note">${E(voucherLabel(item))}</small>` : ""}</div>
          ${badge(item.active ? "منشور" : "مسودة",item.active ? "green" : "gray")}
          <button class="button secondary" type="button" data-goal-edit="${E(item.id)}">تعديل</button></div>`)}</section>
        ${vm ? `<section class="detail-block goal-rows"><h3>قسائم الأهداف</h3><div class="goal-sim-tiles compact">${[["issued","صدرت"],["active","فعّالة"],["used","استُخدمت"],["expired","انتهت"]].map(([k,t])=>`<div><small>${E(t)}</small><strong>${E(vm[k] ?? 0)}</strong></div>`).join("")}<div><small>أُضيف إلى الأرصدة</small><strong>${E(Number(vm.credited ?? 0).toLocaleString("en-US"))} ل.س</strong></div></div>
          ${rows((programme.vouchers ?? []).slice(0,12),v=>`<div class="list-row"><div class="grow"><strong>${E(v.code)} · ${E(v.marketer)}</strong><small>${E(v.title)} · ${v.status === "used" ? `أُضيف ${E(Number(v.amount).toLocaleString("en-US"))} ل.س${v.order_no ? ` · طلب #${E(v.order_no)}` : ""}` : `حتى ${E(damascusInput(v.expires_at).replace("T"," "))}`}</small></div>${badge({active:"فعّالة",used:"مستخدمة",expired:"منتهية"}[v.status] ?? v.status,{active:"green",used:"blue",expired:"red"}[v.status] ?? "gray")}</div>`)}</section>` : ""}
        <section class="detail-block"><h3>تقدم المشاركات</h3>${rows(programme.goal_results??[],r=>`<div class="list-row"><div class="grow"><strong>${E(r.title)} · ${E(r.marketer)}</strong><small>${E(r.progress)} / ${E(r.target)} · ${r.eligible===false?"لم تبلغ حد المشاركة":"مشاركة مؤهلة"}</small></div></div>`)}</section>`;
    } else if (tab === "claims") {
      const states={pending:"قيد المراجعة",preparing:"قيد التجهيز",with_captain:"مع الكابتن",fulfilled:"تم الاستلام",rejected:"ألغي"};
      body=`<section class="detail-block"><h3>طلبات جوائز المسوّقات</h3>${rows(programme.claims,claim=>{const stage=claim.stage??claim.state;return `<div class="detail-block"><div class="list-row"><div class="grow"><strong>#${E(claim.request_no??"—")} · ${E(claim.reward_name)} · ${E(claim.marketer)}</strong><small>${E(claim.cost)} نقطة · ${E(claim.product??"")}</small></div>${badge(states[stage]??stage,stage==="fulfilled"?"green":"gray")}</div><p>${E(claim.recipient_name??"")} · ${E(claim.phone??"")}<br>${E(claim.address??"")}</p>${claim.captain?`<p>الكابتن: ${E(claim.captain)}</p>`:""}${claim.state==="pending"?`<form data-programme-form="club_claim" data-claim="${E(claim.id)}" data-revision="${E(claim.revision??0)}" class="form-grid">${stage==="pending"?choice("captain","كابتن ومستودع التجهيز",captains):""}${stage==="pending"&&!String(claim.address??"").trim()&&claim.kind!=="cash"?`<p class="wide muted">لا يوجد عنوان استلام لهذا الطلب. أدخلي بيانات المستلمة قبل التجهيز.</p>${text("recipient_name","اسم المستلمة",claim.recipient_name??"",'maxlength="120"')}${text("recipient_phone","رقم المستلمة",claim.phone??"",'inputmode="tel" maxlength="20"')}${text("recipient_address","عنوان الاستلام","",'maxlength="500"')}`:""}${text("note","ملاحظة أو إثبات استلام الهدية المرتجعة", "",'maxlength="300"')}<div class="button-row wide">${stage==="pending"?'<button class="button primary" type="submit" value="prepare">تجهيز وإسناد الجائزة</button>':stage==="preparing"?'<button class="button primary" type="submit" value="dispatch">تسليمها للكابتن</button>':""}<button class="button danger" type="submit" value="${stage==="with_captain"?"returned":"cancel"}">${stage==="with_captain"?"إثبات استرجاع الهدية وإلغاء":"إلغاء ورد النقاط"}</button></div></form>`:""}</div>`;})}</section>`;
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
    const host = sheet.querySelector("[data-goal-wizard-host]");
    if (host && wizard) wizard.mount(host);
  }
  function openWizard(existing) {
    wizard?.destroy();
    goal = existing ?? { id: crypto.randomUUID() };
    wizard = createGoalWizard({
      backend, goal: existing ?? null, rewards, collections: (programme.collections ?? []),
      products: data.products.filter((p) => p.active !== false), teams: (data.teams ?? []).filter((team) => team.active !== false),
      setDirty, setBusy: (value) => { saving = value; setBusy(value); },
      onSaved: () => { void reload().catch(() => {}); },
      onCancel: (reason) => { wizard?.destroy(); wizard = null; setDirty(false); render(reason === "done" ? "تم حفظ الهدف." : ""); },
    });
  }

  async function reload() {
    [programme,settings,rewards,goals,cardRows] = await Promise.all([
      backend.rpc("admin_marketer_programme"), backend.read("marketer_programme_settings"),
      backend.read("marketer_rewards"), backend.read("marketer_sales_goals"), backend.read("marketer_home_cards"),
    ]);
    tiers=programme.tiers??[];campaigns=programme.campaigns??[];
    collections.splice(1,collections.length-1,...(programme.collections??[]).map(c=>[c.id,c.name]));
  }
  function problem(error) {
    if (active()) sheet.innerHTML = heading + `<div class="sheet-body"><p role="alert">${E(error.message || "تعذّر تحميل البرنامج.")}</p></div>`;
  }
  void reload().then(()=>{if(start==="goal-wizard")openWizard(null);render();}).catch(problem);

  sheet.addEventListener("click",(event)=>{
    const button=event.target.closest("[data-programme-tab], [data-campaign-edit], [data-goal-edit], [data-reward-edit], [data-new-programme]");
    if (!button || saving) return;
    if (button.dataset.programmeTab) tab=button.dataset.programmeTab;
    if(button.dataset.campaignEdit)campaign=campaigns.find(c=>c.id===button.dataset.campaignEdit)??campaign;
    if(button.dataset.newProgramme==="campaign")campaign={id:crypto.randomUUID()};
    if (button.dataset.goalEdit) openWizard(goals.find((item)=>item.id===button.dataset.goalEdit));
    if (button.dataset.rewardEdit) reward=rewards.find((item)=>item.id===button.dataset.rewardEdit) ?? reward;
    if (button.dataset.newProgramme === "goal") openWizard(null);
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
      if(kind==="club_claim"){
        const args={p_claim:form.dataset.claim,p_revision:Number(form.dataset.revision),p_action:submit?.value,p_captain:value("captain")||null,p_note:value("note")};
        if(submit?.value==="prepare"&&form.elements.namedItem("recipient_address"))args.p_recipient={name:value("recipient_name"),phone:value("recipient_phone").replace(/[\s-]/g,""),address:value("recipient_address")};
        await backend.rpc("club_reward_action",args);
      }else if(kind==="claim"){
        await backend.rpc("admin_marketer_reward_decision",{p_claim:form.dataset.claim,p_accept:submit?.value==="yes",p_note:value("note")});
      } else {
        let table,row;
        if(kind==="reward"){
          table="marketer_rewards";const type=value("kind");
          row={id:reward.id,image_url:value("image_url")||null,category:value("category"),terms:value("terms"),delivery_method:value("delivery_method"),company_cost:Number(value("company_cost")),kind:type,name:value("name"),description:value("description"),points:Number(value("points")),
            cash:type==="cash"?Number(value("cash")):0,product_id:type==="product"?value("product_id")||null:null,
            quantity:Number(value("quantity")),active:fields.has("active"),...dates()};
        }else if(kind==="tier"){
          table="marketer_club_tiers";row={id:Number(form.dataset.tier),title:value("title"),threshold:Number(value("threshold")),benefits:value("benefits")};
        }else if(kind==="campaign"){
          table="marketer_point_campaigns";row={id:campaign.id,title:value("title"),product_id:value("product_id")||null,collection_id:value("collection_id")||null,team_id:value("team_id")||null,extra_points:Number(value("extra_points")),active:fields.has("active"),...dates()};
        }else if(kind==="level_settings"){
          table="marketer_programme_settings";row={id:true,level_days:Number(value("level_days"))};
        }else{
          table="marketer_programme_settings";row={id:true,validity_days:value("days")?Number(value("days")):null};
        }
        const response=await backend.client.from(table).upsert(row,{onConflict:"id"});
        if(response.error)throw Error(response.error.message||"تعذّر حفظ السجل.");
        if(kind==="reward")reward=row;
        if(kind==="campaign")campaign=row;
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
