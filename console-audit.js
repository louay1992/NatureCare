// The activity log in the words of a person (finding 50): who did what to which record, and each change with its old and new
// value. admin_audit lists the entries and the names of their fields; admin_audit_changes brings the values of the page shown.
// The history of one product (console-catalogue.js) is written by the same functions.
//  · KINDS: what each logged table is called and what is said of it;
//  · FIELDS: the Arabic name of every column of those tables, in the order of its form and in its words. A column added by a
//    migration needs its line here; until then the reader sees «حقل آخر», never a name in English;
//  · CODES: the words of the choices a column keeps as a code.
// Nothing here is live: the log is read when it is opened, filtered or turned (owner's decision).
import {escapeHTML as E,number as N,amount,percent,dateTime,longDate,longDateTime,dayKey,counted,ORDER_STATES,MEMBER_STATES,ROUTES} from './console-model.js';
import {icon,button,readError,listHead,noRows,clearButton} from './console-views.js';
import {onPhone,phoneTools,phoneFilters,clearFilters,phoneSearch,phoneCards} from './console-phone-lists.js';
import {missingFunction} from './console-errors.js';
import {wayLink} from './console-way.js';
import {STATES} from './console-availability.js';
import {METRICS} from './console-goal-wizard.js';
import {brandApps} from './console-branding.js';

// ---- what an entry is about ----
// kind: [name in the filter, section, noun of the record, feminine, {action: sentence}]. {} is the record.
const at=(insert,update,remove)=>({INSERT:insert,UPDATE:update,DELETE:remove}),account=noun=>[noun,true,at('أُضيف حساب {}','عُدّلت بيانات {}','حُذف حساب {}')];
const KINDS={
 products:['المنتجات','catalogue','المنتج'],
 product_categories:['الأصناف','catalogue','الصنف'],
 product_media:['وسائط المنتجات','catalogue','المنتج',false,at('أُضيف وسيط إلى {}','عُدّل وسيط في {}','حُذف وسيط من {}')],
 product_relations:['المنتجات المرتبطة','catalogue','المنتج',false,at('أُضيف منتج مرتبط إلى {}','عُدّل منتج مرتبط في {}','أُزيل منتج مرتبط من {}')],
 product_collections:['المجموعات التسويقية','catalogue','المجموعة',true],
 product_collection_items:['منتجات المجموعات','catalogue','المجموعة',true,at('أُضيف منتج إلى {}','عُدّل منتج في {}','أُزيل منتج من {}')],
 product_offers:['العروض','catalogue','العرض'],
 product_offer_gifts:['هدايا العروض','catalogue','العرض',false,at('أُضيفت هدية إلى {}','عُدّلت هدية في {}','أُزيلت هدية من {}')],
 product_availability:['توفّر المنتجات','catalogue','المنتج',false,at('حُدّد توفّر {}','عُدّل توفّر {}','أُزيل ضبط توفّر {}')],
 delivery_provinces:['المحافظات','coverage','المحافظة',true],
 delivery_areas:['المناطق','coverage','المنطقة',true],
 sales_teams:['الفرق','teams','الفريق'],
 team_product_margins:['نسب المشرفات','teams','الفريق',false,at('حُدّدت نسبة المشرفة لمنتج في {}','عُدّلت نسبة المشرفة لمنتج في {}','أُزيلت نسبة المشرفة لمنتج في {}')],
 marketer_memberships:['العضويات','teams','المسوّقة',true,at('أُضيفت عضوية {}','عُدّلت عضوية {}','حُذفت عضوية {}')],
 order_captain:['إعادة إسناد الطلبات','orders','الطلب',false,at('أُسند {}','أُعيد إسناد {}','أُلغي إسناد {}')],
 order_marketer:['تغيير مسوّقة الطلب','orders','الطلب',false,at('حُدّدت مسوّقة {}','غُيّرت مسوّقة {}','أُزيلت مسوّقة {}')],
 user_captain:['الكباتن','staff',...account('الكابتن')],
 user_marketer:['المسوّقات','staff',...account('المسوّقة')],
 user_supervisor:['المشرفات','staff',...account('المشرفة')],
 user_manager:['مديرات المبيعات','staff',...account('مديرة المبيعات')],
 user_deputy:['النائبات','staff',...account('النائبة')],
 access_recovery:['استعادة الدخول','staff','حساب',false,at('سُجّلت استعادة الدخول إلى {}','سُجّلت استعادة الدخول إلى {}','حُذفت استعادة الدخول إلى {}')],
 commerce_settings:['إعدادات التجارة','settings','إعدادات التجارة',true],
 app_brand_logos:['شعارات التطبيقات','settings','الشعار'],
 marketer_rewards:['عروض متجر النقاط','points','عرض متجر النقاط'],
 marketer_club_tiers:['مستويات المسوّقات','points','المستوى'],
 marketer_programme_settings:['إعدادات النقاط','points','إعدادات النقاط',true],
 marketer_point_campaigns:['حملات النقاط','points','حملة النقاط',true],
 marketer_point_adjustments:['تعديلات النقاط','points','المسوّقة',true,at('عُدّلت نقاط {}','عُدّل تعديل نقاط {}','حُذف تعديل نقاط {}')],
 marketer_goal_vouchers:['القسائم','points','المسوّقة',true,at('أُصدرت قسيمة إلى {}','عُدّلت قسيمة {}','حُذفت قسيمة {}')],
 club_admin_operations:['العمليات الإدارية في Plus','points','المسوّقة',true,at('سُجّلت عملية إدارية على {}','عُدّلت عملية إدارية على {}','حُذفت عملية إدارية على {}')],
 marketer_home_cards:['إعلانات الرئيسية','points','إعلان الرئيسية'],
 marketer_sales_goals:['الأهداف','goals','الهدف'],
 goal_settings:['إعدادات أهدافي وتحدّي الفريق','my-goals','إعدادات أهدافي وتحدّي الفريق',true],
};
export const AUDIT_KINDS=Object.fromEntries(Object.entries(KINDS).map(([kind,[name]])=>[kind,name]));
export const VERBS={INSERT:'إضافة',UPDATE:'تعديل',DELETE:'حذف'};
/** The kinds of the filter under the names of their sections, in the order above: [[section, [kind…]]…]. */
export function kindGroups(kinds){
 const groups=new Map(),order=Object.keys(KINDS),place=k=>{const i=order.indexOf(k);return i<0?order.length:i;};
 for(const kind of [...kinds].sort((a,b)=>place(a)-place(b))){
  const section=KINDS[kind]?.[1],name=ROUTES.find(([id])=>id===section)?.[1]||'أقسام أخرى';
  if(!groups.has(name))groups.set(name,[]);groups.get(name).push(kind);
 }
 return [...groups];
}

// ---- the names of the fields ----
// Columns that mean the same in every table, after those of its form.
const SHARED={name:'الاسم',title:'العنوان',description:'الوصف',active:'التفعيل',published:'النشر',status:'الحالة',position:'الترتيب',kind:'النوع',reason:'السبب',phone:'الموبايل',starts_at:'البداية',ends_at:'النهاية',image_url:'الصورة',
 product_id:'المنتج',collection_id:'المجموعة',category_id:'الصنف',team_id:'الفريق',province_id:'المحافظة',captain_id:'الكابتن',member_id:'المسوّقة',membership_id:'المسوّقة',marketer_id:'حساب المسوّقة',auth_user_id:'حساب الدخول',
 supervisor_auth_id:'المشرفة',user_id:'صاحب الحساب',actor:'المنفّذ',created_by:'من أضافه',issued_by:'من أصدرها',decided_by:'صاحب القرار',decided_at:'وقت القرار',operation_id:'رقم العملية',order_id:'الطلب',goal_id:'الهدف',code:'الرمز'};
const FIELDS={
 products:{name:'الاسم',category_id:'الصنف',summary:'الملخص',description:'الوصف التفصيلي',usage:'طريقة الاستخدام',ingredients:'المكونات',warnings:'التنبيهات',tags:'الوسوم',
  price:'السعر',price_usd:'السعر بالدولار',manual_prices:'سعر الليرة',cost:'التكلفة',cost_usd:'التكلفة بالدولار',marketer_profit_cap:'سقف إضافة المسوّقة',max_order_qty:'الحد الأعلى للقطع في الطلب',marketer_points:'نقاط المسوّقة',supervisor_points:'نقاط المشرفة',
  app_published:'النشر',active:'البيع',archived_at:'الأرشفة',published_at:'وقت النشر',sales_unit:'وحدة البيع',barcode:'الباركود',family_name:'اسم المنتج الرئيسي',option_name:'نوع الخيار',option_value:'قيمة الخيار',option_swatch:'لون الخيار',option_position:'ترتيب الخيار',
  pack_of:'منتج العلبة',pack_size:'عدد القطع في العلبة',family_id:'المنتج الرئيسي'},
 product_categories:{name:'الاسم',description:'الوصف',image_url:'الصورة',position:'الترتيب',active:'التفعيل'},
 product_media:{kind:'النوع',role:'الدور',url:'الملف',thumb_url:'الصورة المصغّرة',alt:'نص بديل للصورة',position:'الترتيب',gallery_cover:'غلاف المعرض',frames:'صور الدوران',width:'العرض بالبكسل',height:'الارتفاع بالبكسل',bytes:'حجم الملف بالبايت',mime:'صيغة الملف'},
 product_collections:{name:'الاسم',description:'الوصف',kind:'النوع',cover_url:'الغلاف',starts_at:'تبدأ',ends_at:'تنتهي',position:'الترتيب',active:'التفعيل'},
 product_collection_items:{product_id:'المنتج',collection_id:'المجموعة',position:'الترتيب'},
 product_relations:{related_id:'المنتج المرتبط',kind:'نوع الارتباط',position:'الترتيب',product_id:'المنتج'},
 product_offers:{title:'العنوان',description:'الوصف',kind:'نوع العرض',style:'نوع عرض الخصم',scope:'نطاق العرض',product_ids:'المنتجات',category_id:'الصنف',collection_id:'المجموعة',discount_type:'نوع الخصم',discount_value:'قيمة الخصم',
  buy_qty:'عدد قطع الشراء',get_qty:'عدد القطع المجانية',gift_product_id:'المنتج المجاني',min_total:'حد قيمة السلة',bundle_price:'سعر الباقة',min_qty:'يبدأ من كمية',free_delivery:'التوصيل المجاني',channels:'أين يسري',province_ids:'المحافظات',
  starts_at:'يبدأ',ends_at:'ينتهي',max_per_order:'الحد لكل طلب',total_limit:'الحد الكلي للعرض',everywhere:'يظهر عند كل المسوّقات',customer_app:'يظهر في تطبيق الزبون',active:'التفعيل',position:'الترتيب',queue_position:'الدور في عروض اليوم'},
 product_offer_gifts:{product_id:'الهدية',offer_id:'العرض',position:'الترتيب'},
 product_availability:{product_id:'المنتج',mode:'طريقة تحديد التوفّر',state:'حالة المنتج للمسوّقات',label_text:'نص الوسم للمسوّقة',soon_line:'سطر «سيتوفر قريبًا»',blocked_visibility:'ظهور المنتج حين لا يُطلب',eta_date:'الموعد المتوقع',eta_source:'مصدر الموعد',
  internal_note:'ملاحظة داخلية',revision:'رقم المراجعة',suggestion_hash:'الاقتراح الآلي',suggestion_changed_at:'وقت الاقتراح الآلي'},
 delivery_provinces:{name:'الاسم',active:'التفعيل'},
 delivery_areas:{name:'الاسم',province_id:'المحافظة',fulfillment_mode:'طريقة التوصيل',captain_id:'الكابتن',shipping_company_id:'شركة الشحن',delivery_fee:'أجرة التوصيل على الزبون',officer_fee:'أجر مسؤول الشحن',collection_tiers:'شرائح التحصيل',active:'التفعيل'},
 sales_teams:{name:'اسم الفريق',team_no:'رقم الفريق',join_code:'كود انضمام المسوّقات',supervisor_auth_id:'حساب مشرفة الفريق',manager_id:'حساب مديرة المبيعات',deputy_id:'نائبة مديرة المبيعات',default_margin:'نسبة المشرفة',active:'التفعيل',
  dual_leadership:'القيادة المزدوجة',leader_shares_swapped:'تبديل حصتي المديرة والنائبة',leader_assignment_id:'تعيين القيادة'},
 team_product_margins:{team_id:'الفريق',product_id:'المنتج',margin:'نسبة المشرفة',pin_blocked:'منع تثبيت النسبة'},
 marketer_memberships:{name:'الاسم',phone:'الموبايل',team_id:'الفريق',province_id:'المحافظة',status:'الحالة',requested_at:'وقت الطلب',decided_by:'صاحب القرار',decided_at:'وقت القرار',avatar_path:'الصورة الشخصية'},
 order_captain:{captain_id:'الكابتن',status:'الحالة',cancelled_by:'من ألغى الطلب'},
 order_marketer:{membership_id:'المسوّقة',origin_team_id:'فريق الطلب'},
 access_recovery:{event:'الحدث',role:'صفة الحساب',user_id:'صاحب الحساب',sessions_revoked:'الأجهزة التي خرجت من الحساب'},
 commerce_settings:{supervisor_min:'الحد الأدنى لنسبة المشرفة',supervisor_max:'الحد الأعلى لنسبة المشرفة',supervisor_price_presets:'نسب المشرفة الجاهزة',customer_rise_warn:'تنبيه المشرفة إذا ارتفع سعر الزبون أكثر من',manager_rate:'حصة مديرة المبيعات',deputy_rate:'حصة النائبة',
  withdrawals_enabled:'القبض في التطبيقات',withdrawal_min:'أقل مبلغ للقبض',withdrawal_note:'تعليمات القبض',withdrawal_fee:'أجرة توصيل طلب القبض للكابتن',personal_orders_enabled:'شراء المنتجات من الرصيد',personal_offers:'عروض الشراء من الرصيد',
  door_delivery_enabled:'التوصيل لباب المنزل',door_delivery_fee:'أجرة التوصيل الإضافية لباب المنزل',shamcash_enabled:'الدفع بشام كاش',delivery_payment_methods:'طرق الدفع لطلبات التوصيل',shipping_payment_methods:'طرق الدفع لطلبات الشحن',
  shipping_shamcash_code:'رمز شام كاش لطلبات الشحن',shipping_shamcash_name:'اسم حساب شام كاش لطلبات الشحن',new_days:'مدة شارة «جديد» بالأيام',new_count:'أقصى عدد للمنتجات الجديدة',popular_days:'فترة احتساب الأكثر طلبًا بالأيام',popular_count:'عدد المنتجات الأكثر طلبًا',
  stock_lead_days:'مدة الانتظار التي تراها المسوّقة بالأيام',stock_transit_hours:'مهلة استلام الكابتن بالساعات',direct_supply_hours:'مدة التوريد المباشر بالساعات',direct_supply_provinces:'محافظات التوريد المباشر',availability_gate:'التحقق من التوفّر عند الإرسال',
  team_capacity:'سعة الفريق',team_capacity_warn:'التنبيه قبل اكتمال الفريق'},
 app_brand_logos:{name:'الاسم',app:'التطبيق',image_url:'الشعار داخل التطبيق',launcher_icon:'أيقونة الهاتف',starts_at:'البداية',ends_at:'النهاية',published:'النشر'},
 marketer_rewards:{name:'الاسم',description:'الوصف',kind:'نوع الجائزة',category:'قسم المتجر',points:'تكلفة النقاط',cash:'مبلغ جائزة الرصيد',product_id:'منتج الجائزة',voucher_kind:'نوع القسيمة',voucher_value:'قيمة القسيمة',voucher_terms:'شروط القسيمة',quantity:'كمية الجوائز المخصصة',
  image_url:'الصورة',terms:'شروط الاستبدال',delivery_method:'طريقة الاستلام',company_cost:'تكلفة الهدية على الشركة',badge:'شارة العرض',starts_at:'البداية',ends_at:'النهاية',active:'الإتاحة',sort_order:'ترتيب العرض',archived_at:'الأرشفة'},
 marketer_club_tiers:{title:'اسم المستوى',threshold:'صافي النقاط المطلوبة',benefits:'مزايا المستوى المعلنة'},
 marketer_programme_settings:{level_days:'فترة احتساب الإنجاز بالأيام',validity_days:'صلاحية النقاط الجديدة بالأيام'},
 marketer_point_campaigns:{title:'العنوان',product_id:'المنتج',collection_id:'المجموعة',team_id:'الفريق',extra_points:'نقاط إضافية لكل قطعة',starts_at:'البداية',ends_at:'النهاية',active:'التفعيل'},
 marketer_point_adjustments:{member_id:'المسوّقة',points:'النقاط',reason:'السبب',expires_at:'تنتهي',applied:'النقاط المطبّقة',debt_added:'النقاط المتبقية على المسوّقة'},
 marketer_goal_vouchers:{title:'العنوان',kind:'نوع القسيمة',value:'قيمة القسيمة',cap:'الحد الأعلى للخصم',min_order:'الحد الأدنى للطلب',state:'الحالة',source:'المصدر',reason:'السبب',issued_at:'وقت الإصدار',expires_at:'تنتهي',used_at:'وقت الاستخدام',order_no:'رقم الطلب',amount:'المبلغ المستخدم',
  cancelled_at:'وقت الإلغاء',cancelled_by:'من ألغاها',cancel_reason:'سبب الإلغاء'},
 club_admin_operations:{kind:'العملية',member_id:'المسوّقة',reason:'السبب',target:'موضوع العملية',detail:'تفاصيل العملية',result:'نتيجة العملية'},
 marketer_home_cards:{name:'الاسم',description:'الوصف',image_url:'الصورة',target_type:'نوع الوجهة',target_value:'الوجهة',team_id:'الفريق',province_id:'المحافظة',starts_at:'البداية',ends_at:'النهاية',position:'ترتيب العرض',published:'النشر'},
 marketer_sales_goals:{title:'العنوان',metric:'معيار الهدف',target:'العدد المطلوب',product_id:'المنتج',collection_id:'المجموعة',team_id:'الفريق',minimum_contribution:'الحد الأدنى للطلبات الشخصية',reward:'الجائزة',reward_id:'جائزة عينية من المتجر',
  voucher_kind:'نوع القسيمة',voucher_value:'قيمة القسيمة',voucher_cap:'الحد الأعلى للقسيمة',voucher_days:'مدة صلاحية القسيمة بالأيام',max_winners:'الحد الأقصى للفائزات',starts_at:'البداية',ends_at:'النهاية',active:'التفعيل'},
 goal_settings:{personal_goals_enabled:'أهدافي',team_challenges_enabled:'تحدّي الفريق',challenge_funding_enabled:'حجز الجوائز',challenge_close_policy:'إغلاق التحدّي',challenge_value_basis:'قيمة المبيعات',challenge_settle_hours:'مهلة تثبيت النتائج بالساعات',
  challenge_max_days:'أقصى مدة للتحدّي بالأيام',challenge_max_prize:'سقف الجائزة'},
};
export const fieldName=(kind,field)=>FIELDS[kind]?.[field]||SHARED[field]||'حقل آخر';
// The order of the form; what it does not hold comes last, as the server sent it.
const formOrder=(kind,list,of=x=>x)=>{const order=Object.keys(FIELDS[kind]||{}),place=x=>{const i=order.indexOf(of(x));return i<0?order.length:i;};return [...list].sort((a,b)=>place(a)-place(b));};

// ---- the words of the values ----
const PERCENT=new Set(['default_margin','margin','supervisor_min','supervisor_max','customer_rise_warn','manager_rate','deputy_rate','marketer_profit_cap']),DOLLARS=new Set(['price_usd','cost_usd']);
// A switch whose form asks the other way round.
const SWITCHES={manual_prices:['تلقائي بحسب سعر الصرف','يدوي']};
const VOUCHER={fixed:'مبلغ ثابت',percent:'نسبة'},PAYMENTS={cash:'نقدًا',shamcash_cod:'شام كاش عند الاستلام',shamcash_prepaid:'شام كاش مسبقًا'};
const CODES={
 product_media:{kind:{image:'صورة',video:'فيديو',spin360:'360° بإطارات',panorama:'بانوراما'},role:{'':'صورة عادية',card:'غلاف البطاقة',detail:'صورة تفصيلية',video_cover:'غلاف فيديو'}},
 product_collections:{kind:{curated:'اختيارات الإدارة',campaign:'حملة بفترة'}},product_relations:{kind:{complement:'منتج مكمل',alternative:'بديل'}},
 product_offers:{kind:{discount:'خصم',multibuy:'قطعة بسعر مخفض مع الشراء',bundle:'قطع مجانية من المنتج نفسه',gift:'منتج مجاني مع منتج',combo:'باقة منتجات بسعر واحد',delivery:'توصيل مجاني مع منتج',basket:'هدية أو خصم عند بلوغ قيمة السلة'},
  scope:{products:'منتجات محددة',category:'صنف',collection:'مجموعة',all:'كل المنتجات'},discount_type:{percent:'نسبة',amount:'مبلغ ثابت'},channels:{customer:'طلبات الزبائن',personal:'الشراء من الرصيد'},style:{regular:'خصم عادي',daily:'عرض اليوم',clearance:'تصفية بكمية محدودة'}},
 product_availability:{mode:{auto:'تلقائي',manual:'يدوي'},state:()=>Object.fromEntries(STATES.map(([id,name])=>[id,name])),blocked_visibility:{show:'يظهر بوسمه ولا يُطلب',hide:'يُخفى'}},
 marketer_memberships:{status:()=>MEMBER_STATES},delivery_areas:{fulfillment_mode:{delivery:'توصيل',shipping:'شحن'}},
 commerce_settings:{delivery_payment_methods:PAYMENTS,shipping_payment_methods:PAYMENTS},
 app_brand_logos:{app:()=>Object.fromEntries(brandApps.map(x=>[x.id,x.name])),launcher_icon:()=>Object.fromEntries(brandApps.flatMap(x=>x.icons).map(x=>[x.id,x.name]))},
 order_captain:{status:()=>Object.fromEntries(Object.entries(ORDER_STATES).map(([id,[name]])=>[id,name]))},
 access_recovery:{event:{requested:'طُلبت استعادة الدخول',issued:'أُصدرت كلمة مرور مؤقتة',failed:'تعذّرت الاستعادة',changed_by_user:'غيّر صاحب الحساب كلمة المرور'},
  role:{admin:'الإدارة',captain:'كابتن',marketer:'مسوّقة',supervisor:'مشرفة',manager:'مديرة مبيعات',deputy:'نائبة'}},
 marketer_home_cards:{target_type:{none:'بلا وجهة',product:'منتج',category:'صنف',section:'قسم في التطبيق',web:'رابط خارجي'}},
 marketer_rewards:{kind:{cash:'رصيد مالي',product:'منتج',gift:'هدية أو خدمة',voucher:'قسيمة'},category:{product:'منتجات NatureCare',sales:'أدوات البيع',cash:'رصيد مالي',gift:'هدايا وخدمات'},voucher_kind:VOUCHER},
 marketer_sales_goals:{metric:()=>Object.fromEntries(Object.entries(METRICS).map(([id,[name]])=>[id,name])),voucher_kind:VOUCHER},
 goal_settings:{challenge_close_policy:{at_target:'إغلاق عند بلوغ الهدف',at_end:'احتساب حتى نهاية المدة'},challenge_value_basis:{company_price:'سعر الشركة',marketer_price:'سعر المسوّقة',customer_invoice:'فاتورة الزبون'}},
 marketer_goal_vouchers:{kind:VOUCHER,state:{active:'فعّالة',used:'مستخدمة',cancelled:'ملغاة'},source:{goal:'من هدف',manual:'يدوية'}},
 club_admin_operations:{kind:{issue_vouchers:'إصدار قسائم',voucher_cancel:'إلغاء قسيمة',voucher_extend:'تمديد قسيمة',adjust_points:'تعديل نقاط',duplicate_reward:'نسخ عرض'}},
};
// Two columns are typed as a choice, but a person writes them.
const WRITTEN=new Set(['eta_source','delivery_method']);
export function codeWord(kind,field,code){
 if(WRITTEN.has(field))return String(code);
 const words=CODES[kind]?.[field],list=typeof words==='function'?words():words;
 return list&&Object.hasOwn(list,code)?list[code]:'قيمة أخرى';
}

// ---- one change ----
const LONG=90,blank=v=>v==null||v===''||Array.isArray(v)&&!v.length;
const picture=url=>/^https:\/\/[^\s"'<>\\]+$/.test(url);
const latin=text=>`<bdi dir="ltr">${E(text)}</bdi>`;
/** One value of a field; `unit`: with its currency, which the first of two amounts leaves to the second. */
function valueHTML(kind,{field,type},value,unit=true){
 if(type==='bool')return E((SWITCHES[field]||['لا','نعم'])[value?1:0]);
 if(type==='money'){const currency=DOLLARS.has(field)?'$':'ل.س';return unit?amount(value,currency):`<bdi>${N(value)}</bdi>`;}
 if(type==='number')return `<bdi>${PERCENT.has(field)?percent(value,{max:2}):N(value)}</bdi>`;
 if(type==='time')return E(longDateTime(value));
 if(type==='date')return E(longDate(value));
 if(type==='code')return latin(value);
 if(type==='image')return picture(String(value))?`<a class="audit-picture" href="${E(value)}" target="_blank" rel="noopener noreferrer"><img src="${E(value)}" alt="فتح الصورة" loading="lazy" referrerpolicy="no-referrer" width="40" height="40"></a>`:'صورة';
 const words=[value].flat().map(v=>type==='choice'?codeWord(kind,field,v):String(v)).join('، ');
 return `«<bdi>${E(words)}</bdi>»`;
}
/** A change as a sentence: «السعر: من 12,000 إلى 15,000 ل.س». `event`: the entry has no old value at all, and says so once. */
export function changeLine(kind,change,{event=false}={}){
 const {field,type}=change,name=`<b>${E(fieldName(kind,field))}</b>: `,was='before' in change,is='after' in change,before=blank(change.before),after=blank(change.after);
 if(change.hidden)return name+'تغيّر، والقيمة محجوبة';
 if(type==='data')return name+(was&&is?'تغيّرت التفاصيل':'سُجّلت التفاصيل');
 const say=(v,unit)=>valueHTML(kind,change,v,unit);
 if(!was||!is||change.before_missing){
  const value=is?change.after:change.before,missing=change.before_missing&&!event?'. لم تُسجَّل القيمة السابقة':'';
  if(blank(value))return name+'فارغ'+missing;
  return (type==='text'&&String(value).length>LONG?folded(name,'النص الكامل',[['',value]]):name+say(value))+missing;
 }
 if(type==='text'&&[change.before,change.after].some(v=>String(v??'').length>LONG))return folded(name,before?'أُضيف النص':after?'أُفرغ النص':'تغيّر النص',[['قبل التعديل',change.before],['بعد التعديل',change.after]]);
 if(before&&after)return name+'فارغ';
 if(before)return name+say(change.after)+'، وكان فارغًا';
 if(after)return name+'أصبح فارغًا، وكان '+say(change.before);
 return `${name}من ${say(change.before,false)} إلى ${say(change.after)}`;
}
// A long text is not cut: it unfolds, the old above the new.
const folded=(name,word,parts)=>`<details class="audit-text"><summary><span>${name}${E(word)}</span>${icon('caret-down')}</summary>${parts.map(([title,text])=>`<div>${title?`<small>${E(title)}</small>`:''}<p>${blank(text)?'فارغ':`<bdi>${E(text)}</bdi>`}</p></div>`).join('')}</details>`;

// ---- one entry ----
// Where the record of an entry opens. A decision on availability is made in the window of its product; the log names an account
// by its sign-in, which is the id of a leader's window only, so a captain and a marketer are looked for by name in their list.
function wayOf({kind,target,name,changes}){
 if(kind==='product_availability'&&target?.id)return {...target,page:'products'};
 const role=kind==='access_recovery'&&target&&changes?.find(c=>c.field==='role')?.after;
 if(['supervisor','manager','deputy'].includes(role))return {...target,page:role};
 return ['captain','marketer'].includes(role)?{route:target.route,page:role,search:name}:target;
}
/** «عُدّل المنتج [زيت الأرغان] بواسطة هدى»: the record is a link where the account may open it (console-way.js). */
export function auditSentence(row,{canRead=()=>true}={}){
 const [,,noun='السجل',fem=false,own]=KINDS[row.kind]||[],name=String(row.name||'').trim(),bare=noun.replace(/^ال/,'');
 const target=wayOf(row),link=words=>target?wayLink(target,words,{canRead}):`<b class="audit-name"><bdi>${E(words)}</bdi></b>`;
 // «فريق الورد» and «طلب #1234» hold the noun already.
 const record=!name?link(noun):name.split(' ')[0]===bare?link(name):`${E(noun)} ${link(name)}`;
 const said=own?.[row.action]||({INSERT:'أُضيف',DELETE:'حُذف'}[row.action]||'عُدّل')+(fem?'ت':'')+' {}';
 return said.split('{}').map(E).join(record)+(row.actor?` بواسطة <bdi class="audit-actor">${E(row.actor)}</bdi>`:'');
}
const SHOWN=3;
/** What changed: three lines stand and the rest unfold. Without values (an older server, a failed read) the names of the fields. */
export function entryChanges(row){
 const note=text=>`<p class="audit-note">${text}</p>`,reason=row.reason?note(`<b>السبب</b>: <bdi>${E(row.reason)}</bdi>`):'';
 if(!row.changes){
  const names=formOrder(row.kind,row.fields||[]).map(f=>fieldName(row.kind,f));
  return (names.length?note('الحقول المتغيرة: '+E([...new Set(names)].join('، '))):'')+reason;
 }
 const update=row.action==='UPDATE',side=row.action==='DELETE'?'before':'after';
 // An added or removed record does not say again the name its sentence holds.
 const list=formOrder(row.kind,row.changes,c=>c.field).filter(c=>update||blank(row.name)||c[side]!==row.name),line=c=>`<li>${changeLine(row.kind,c,{event:row.no_before})}</li>`;
 const more=list.slice(SHOWN);
 return (list.length?`<ul class="audit-changes">${list.slice(0,SHOWN).map(line).join('')}</ul>`:'')
  +(more.length?`<details class="audit-more"><summary><span>${E(counted(more.length,update?'تعديل':'حقل','آخر'))}</span>${icon('caret-down')}</summary><ul class="audit-changes">${more.map(line).join('')}</ul></details>`:'')
  +reason+(row.no_before?note('لا قيمة سابقة لهذا الحدث'):'');
}

// ---- reading ----
/**
 * Reads one page and draws it. The values take a second read: an answer within `wait` ms makes one drawing with them, so the
 * rows do not grow under the reader's eyes; a slower one draws the names first. `model` remembers a server without the function.
 * draw({...result, values}): '' settled, 'loading', or 'failed' (the list stands, without its values).
 */
export async function readAudit(backend,filters,offset,draw,{model={},wait=700}={}){
 const answer=await backend.audit(filters,offset),page=answer&&Array.isArray(answer.rows)?answer:{total:0,offset:0,rows:[],kinds:[]},ids=page.rows.map(r=>r.id).filter(id=>id!=null);
 if(!ids.length||model.plain)return draw({...page,values:''});
 let done=false,timer;
 const values=backend.rpc('admin_audit_changes',{p_ids:ids}).then(r=>{
  const by=new Map((r?.rows||[]).map(x=>[x.id,x]));return {...page,rows:page.rows.map(row=>({...row,...by.get(row.id)})),values:''};
 },e=>{if(missingFunction(e))model.plain=true;return {...page,values:model.plain?'':'failed'};}).then(result=>{done=true;clearTimeout(timer);return result;});
 await Promise.race([values,new Promise(r=>{timer=setTimeout(r,wait);})]);
 if(!done)draw({...page,values:'loading'});
 draw(await values);
}
// The names of one product that are followed back.
const RENAMES=5;
/**
 * The history of a product, with the values of its own changes. admin_product_history gives no id of an entry, so they are
 * found in the log by their moment and their fields; what is not found keeps the names of its fields. `log`: the account may
 * read the activity log.
 */
export async function productHistory(backend,id,name,{log=true}={}){
 const rows=await backend.productHistory(id)||[],own=rows.filter(r=>r.kind==='products'),key=r=>[r.at,r.action,[...(r.fields||[])].sort()].join('|');
 if(!log||!own.length)return rows;
 const from=dayKey(own.reduce((a,r)=>r.at<a?r.at:a,own[0].at)),left=[],names=[name];
 try{
  // The log keeps the name an entry had then, so what came before a rename is looked for under the older name.
  for(let n=0;n<names.length&&n<RENAMES&&left.length<own.length;n++){
   const found=(await backend.rpc('admin_audit',{p_filters:{kind:'products',search:names[n],from},p_limit:100,p_offset:0}))?.rows?.filter(r=>!left.some(x=>x.id===r.id))||[];
   if(!found.length)continue;
   const values=new Map(((await backend.rpc('admin_audit_changes',{p_ids:found.map(r=>r.id)}))?.rows||[]).filter(r=>r.entity_id===id).map(r=>[r.id,r]));
   for(const r of found)if(values.has(r.id))left.push({...r,...values.get(r.id),key:key(r)});
   for(const r of values.values())for(const c of r.changes||[])if(c.field==='name'&&c.before&&!names.includes(c.before))names.push(c.before);
  }
 }catch{/* What was found keeps its values; the others show the names of their fields. */}
 return rows.map(r=>{
  const i=r.kind==='products'?left.findIndex(x=>x.key===key(r)):-1;if(i<0)return r;
  const {changes,no_before,reason}=left.splice(i,1)[0];return {...r,changes,no_before,reason};
 });
}
export function historyView(rows){
 if(!rows?.length)return '<p class="muted">لا توجد تغييرات مسجلة.</p>';
 return `<ol class="audit-history">${rows.map(r=>`<li><p class="audit-said">${auditSentence({...r,name:r.collection||''})}</p><small>${E(longDateTime(r.at))}</small>${entryChanges(r)}</li>`).join('')}</ol>`;
}

// ---- the page: filtered and paged on the server ----
export const blankAudit=()=>({filters:{search:'',kind:'',action:'',from:'',to:''},offset:0,result:null,loading:false,error:''});
export function auditPage(s){
 const a=s.audit||blankAudit(),f=a.filters,res=a.result,kinds=res?.kinds||Object.keys(AUDIT_KINDS),phone=onPhone();
 const option=key=>([v,l])=>`<option value="${E(v)}" ${v===f[key]?'selected':''}>${E(l)}</option>`,sel=(key,label,options)=>`<label class="filter-control"><span class="sr-only">${E(label)}</span><select data-audit-filter="${key}" aria-label="${E(label)}">${options}</select>${icon('caret-down')}</label>`;
 const kindName=k=>AUDIT_KINDS[k]||'سجلات أخرى',sections=kindGroups(kinds).map(([name,list])=>`<optgroup label="${E(name)}">${list.map(k=>option('kind')([k,kindName(k)])).join('')}</optgroup>`).join('');
 const choices=`${sel('kind','النوع',option('kind')(['','كل الأنواع'])+sections)}${sel('action','العملية',[['','كل العمليات'],['INSERT','إضافة'],['UPDATE','تعديل'],['DELETE','حذف']].map(option('action')).join(''))}
  <label class="field compact"><span>من</span><input type="date" data-audit-filter="from" value="${E(f.from)}"></label><label class="field compact"><span>إلى</span><input type="date" data-audit-filter="to" value="${E(f.to)}"></label>`;
 const bar=phone?phoneTools(phoneSearch('data-audit-filter="search"',f.search,'البحث في السجل باسم السجل أو المنفذ'),phoneFilters('audit-filters',choices,{active:['kind','action','from','to'].filter(k=>f[k]).length,clear:clearFilters('list-clear','audit'),count:res?counted(res.total,'سجل'):''}))
  :`<div class="toolbar"><label class="page-search">${icon('magnifying-glass')}<input type="search" data-audit-filter="search" placeholder="اسم السجل أو المنفذ…" aria-label="البحث في السجل" value="${E(f.search)}"></label><div class="toolbar-end filters">
  ${choices}
  ${a.loading?'<span class="count-label" role="status">جارٍ التحديث…</span>':''}</div></div>`;
 let body;
 if(a.error&&!res)body=readError(a.error,'audit-retry');
 else if(!res)body='<p class="padded" role="status">جارٍ تحميل السجل…</p>';
 else if(!res.rows.length)body=noRows({filtered:Object.values(f).some(Boolean),clear:clearButton('list-clear','audit'),title:'لا سجلات بعد',text:'تظهر التغييرات بعد أول عملية محفوظة.',icon:'clock-counter-clockwise'});
 else{
  const from=res.offset+1,to=res.offset+res.rows.length,total=Number(res.total),canRead=section=>!s.routes||s.routes.some(([id])=>id===section);
  const said=r=>`<p class="audit-said">${auditSentence(r,{canRead})}</p>`,time=r=>`<small class="audit-time">${E(dateTime(r.at))}</small>`,row=r=>`data-audit-row="${E(r.id)}"`;
  const list=phone?phoneCards(res.rows.map(r=>`<article class="record-card audit-card" ${row(r)}>${said(r)}${time(r)}${entryChanges(r)}</article>`),'سجل العمليات')
   :`<div class="table-scroll"><table class="catalogue-table audit-table"><thead><tr><th>الوقت</th><th>العملية</th><th>التغييرات</th></tr></thead><tbody>${res.rows.map(r=>`<tr ${row(r)}><td>${time(r)}</td><td>${said(r)}</td><td>${entryChanges(r)||'—'}</td></tr>`).join('')}</tbody></table></div>`;
  body=`${a.error?readError(a.error,'audit-retry'):res.values==='failed'?readError('تعذّر تحميل القيم القديمة والجديدة. تظهر أسماء الحقول وحدها.','audit-retry'):''}${list}
   <div class="table-caption pager"><span>${N(from)}–${N(to)} من ${N(total)}</span><span class="button-row">${res.offset>0?button('السابق','audit-page','prev','secondary'):''}${to<total?button('التالي','audit-page','next','secondary'):''}</span></div>`;
 }
 return `<section class="panel orders-panel">${listHead('سجل العمليات','كل تغيير في بيانات التجارة والمستخدمين والطلبات الإدارية: من نفّذه، ومتى، وعلى أي سجل، والقيمة قبل التعديل وبعده. أحداث كل طلب في «تتبع الأثر» داخله.')}${bar}${body}</section>`;
}
