import {blankData} from './console-model.js';
export class ConsoleBackend {
  constructor(client){this.client=client;}
  async rpc(name,args){const r=await this.client.rpc(name,args);if(r.error)throw Error(r.error.message||'تعذر تنفيذ العملية');return r.data;}
  async read(table,columns='*',key='id'){const all=[];for(let start=0;;start+=1000){let q=this.client.from(table).select(columns);for(const k of key.split(','))q=q.order(k);const r=await q.range(start,start+999);if(r.error)throw Error(r.error.message||'تعذر قراءة البيانات');all.push(...r.data);if(r.data.length<1000)return all;}}
  async load(){
    // Each promise must succeed: partial loads must never appear as zero balances.
    const results=await Promise.all([
      this.rpc('commerce_admin_data'),this.rpc('commerce_operations_summary'),this.rpc('admin_products'),
      this.rpc('working_orders',{p_history_limit:300}),this.read('captains'),this.read('warehouses'),
      this.readStock(),this.read('captain_balances','*','captain_id'),
      this.client.from('captain_payments').select('*').order('created_at',{ascending:false}).limit(100),
      this.client.from('notifications').select('*').order('created_at',{ascending:false}).limit(100),
      this.read('stock_reservations','*','order_id,product_id'), this.rpc('commerce_sales_results'),
      this.client.from('price_requests').select('*').eq('status','pending').order('created_at'),
      this.rpc('earnings_admin_overview')
    ]);
    for(const r of [...results.slice(8,10),results[12]])if(r.error)throw Error(r.error.message||'تعذر تحميل السجلات');
    const [commerce,operations,products,orders,captains,warehouses,stock,balances,payments,notifications,reservations,salesResults,priceRequests,earnings]=results;
    return {...blankData(),...commerce,operations,products,orders,priceRequests:priceRequests.data||[],captains,warehouses,stock,balances,reservations,salesResults,payments:payments.data||[],notifications:notifications.data||[],earnings:earnings||blankData().earnings};
  }
  async readStock(){const all=[];for(let start=0;;start+=1000){const r=await this.client.from('stock').select('*').order('warehouse_id').order('product_id').range(start,start+999);if(r.error)throw Error(r.error.message);all.push(...r.data);if(r.data.length<1000)return all;}}
  async inventory(warehouse){
    const rows=[];
    for(let start=0;;start+=1000){
      const {data,error}=await this.client.rpc('warehouse_inventory',{p_warehouse:warehouse}).order('product_id').range(start,start+999);
      if(error)throw Error(error.message);
      rows.push(...data);
      if(data.length<1000)return rows;
    }
  }
  async managedStaff(){
    const rows=[];
    for(let start=0;;start+=1000){
      const {data,error}=await this.client.rpc('staff_directory').order('id').range(start,start+999);
      if(error)throw Error(error.message);
      rows.push(...data);
      if(data.length<1000)return rows;
    }
  }
  async staffDirectory(practiceUsers){
    const requests=[
      ['حسابات الموظفين',this.managedStaff()],
      ['كباتن التوصيل',this.read('captains','id,auth_user_id,name,phone,email,active')],
      ['عضويات المسوّقات',this.read('marketer_memberships','id,auth_user_id,name,phone,team_id,status')],
      ['مسؤولات الفرق',this.rpc('team_directory').then(dir=>dir.accounts)],
      ['حسابات الفرق',practiceUsers().then(dir=>dir.users)]
    ];
    const failures=[];
    const results=await Promise.allSettled(requests.map(([,request])=>request));
    const [managed,captains,members,leaders,practice]=results.map((result,i)=>{
      if(result.status==='fulfilled'&&Array.isArray(result.value))return result.value;
      failures.push(requests[i][0]);
      return [];
    });
    const live=new Map();
    for(const a of managed)live.set(a.id,{...a,canAssign:a.role==='marketer'&&!a.team_id,canRecover:a.role!=='captain',entry:a.role==='captain'?'/captain':'/staff-access.html'});
    for(const c of captains){
      const key=c.auth_user_id||'captain:'+c.id;
      const existing=live.get(key);
      live.set(key,{...existing,id:key,role:'captain',name:c.name,phone:c.phone||existing?.phone||(/^09\d{8}@captain\.local$/i.test(c.email)?c.email.split('@')[0]:null),
        active:c.active,unlinked:!c.auth_user_id,entry:c.auth_user_id?'/captain':null});
    }
    for(const m of members){
      const key=m.auth_user_id||'member:'+m.id;
      const existing=live.get(key);
      live.set(key,{...existing,id:key,role:'marketer',name:existing?.name||m.name,phone:existing?.phone||m.phone,
        canAssign:false,team_id:m.team_id,membership:m.status,unlinked:!m.auth_user_id});
    }
    for(const a of leaders)if(!live.has(a.id))live.set(a.id,a);
    const staff=[...live.values(),...practice.map(a=>({...a,entry:'/console/practice',
      membership:a.role==='marketer'?(a.approved?'approved':'pending'):null}))];
    staff.sort((a,b)=>a.name.localeCompare(b.name,'ar')||a.role.localeCompare(b.role)||a.id.localeCompare(b.id));
    return {staff,leaders,staffFailures:failures,staffLoaded:true};
  }
  async createStaff(request,data){
    const result=await this.client.functions.invoke('staff-create',{body:{...data,request}});
    if(result.error){
      const detail=await result.error.context?.json?.().catch(()=>null);
      throw Error(detail?.error||'تعذر إنشاء الحساب. تحقق من الاتصال ثم أعد المحاولة.');
    }
    if(!result.data?.created)throw Error('تعذر التحقق من إنشاء الحساب.');
  }
  // Administrator-assisted access recovery: the server returns a one-time password once; nothing is stored.
  async recoverAccess(request,user,reason){
    const result=await this.client.functions.invoke('staff-recover-access',{body:{request,user_id:user,reason}});
    if(result.error){
      const detail=await result.error.context?.json?.().catch(()=>null);
      throw Error(detail?.error||'تعذر إكمال الاستعادة. تحقق من الاتصال ثم أعد المحاولة.');
    }
    if(!result.data?.password)throw Error('تعذر التحقق من الاستعادة.');
    return result.data;
  }
  // Sales-team earnings ledger. The server computes balances; these only record decisions.
  earningsAdjust(id,user,kind,amount,reason){return this.rpc('earnings_admin_adjust',{p_id:id,p_user:user,p_kind:kind,p_amount:amount,p_reason:reason});}
  earningsWithdrawal(id,paid,note){return this.rpc('earnings_admin_withdrawal',{p_id:id,p_paid:paid,p_note:note||null});}
  earningsSettings(data){return this.rpc('earnings_save_settings',{p_data:data});}
  earningsStatement(user){return this.rpc('earnings_admin_statement',{p_user:user});}
  earningsBook(order){return this.rpc('earnings_book_delivered',{p_order:order});}
  save(kind,id,data){return this.rpc('commerce_save',{p_kind:kind,p_id:id||null,p_data:data});}
  saveProduct(id,create,data){
    return this.rpc('commerce_save_product',{p_id:id,p_create:create,p_data:data});
  }
  async uploadMedia(file){
    const extensions={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/avif':'avif','video/mp4':'mp4','video/webm':'webm'};
    const extension=extensions[file.type];
    if(!extension || !file.size || file.size>50*1024*1024)throw Error('اختر صورة أو فيديو مدعوماً بحجم أقصاه 50 ميغابايت.');
    const bucket=this.client.storage.from('catalogue-media');
    const path=crypto.randomUUID()+'.'+extension;
    const result=await bucket.upload(path,file,{contentType:file.type,upsert:false});
    if(result.error)throw Error('تعذر رفع الملف. '+result.error.message);
    return bucket.getPublicUrl(path).data.publicUrl;
  }
  assign(order,captain){return this.rpc('assign_order',{p_order:order,p_captain:captain});}
  // Administrator-created area orders. The server prices, assigns and checks the quote revision again on submit.
  async quoteAdminOrder(o){
    if(o.mode==='member')return this.rpc('commerce_admin_quote_order',{p_member:o.member,p_province:o.province,p_area:o.area,p_items:o.items});
    return this.rpc('commerce_admin_quote_direct_order',{p_province:o.province,p_area:o.area,p_items:o.items});
  }
  async submitAdminOrder(request,revision,o){
    if(o.mode==='member')return this.rpc('commerce_admin_submit_order',{p_request:request,p_revision:revision,p_member:o.member,p_province:o.province,p_area:o.area,p_customer:o.customer,p_items:o.items});
    return this.rpc('commerce_admin_submit_direct_order',{p_request:request,p_revision:revision,p_province:o.province,p_area:o.area,p_customer:o.customer,p_items:o.items});
  }
  decidePrice(request,approve,note){return this.rpc('decide_price_request',{p_id:request,p_approve:!!approve,p_note:note?.trim()||null});}
  // One entry point for administrator order actions; the server validates every transition.
  async orderAction(order,kind,param,note,restock=true){
    const n=note?.trim()||null;
    if(kind==='status')return this.rpc('set_order_status',{p_order:order,p_status:param,p_note:n});
    if(kind==='deliver')return this.rpc('deliver_order',{p_order:order,p_note:n});
    if(kind==='cancel')return this.rpc('cancel_order',{p_order:order,p_note:n});
    if(kind==='restore')return this.rpc('restore_order',{p_order:order,p_note:n});
    if(kind==='return')return this.rpc('return_order',{p_order:order,p_restock:!!restock,p_note:n});
    if(kind==='note')return this.rpc('set_order_note',{p_order:order,p_note:n});
    throw Error('إجراء غير معروف');
  }
  async orderDetails(id){const [items,events]=await Promise.all([
    this.client.from('order_items').select('*').eq('order_id',id),
    this.client.from('order_events').select('*').eq('order_id',id).order('created_at',{ascending:false}).limit(50)
  ]);if(items.error||events.error)throw Error('تعذر تحميل تفاصيل الطلب. أعد المحاولة.');return {items:items.data||[],events:events.data||[]};}
}
