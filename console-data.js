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
      this.read('stock_reservations','*','order_id,product_id'), this.rpc('commerce_sales_results')
    ]);
    for(const r of results.slice(8,10))if(r.error)throw Error(r.error.message||'تعذر تحميل السجلات');
    const [commerce,operations,products,orders,captains,warehouses,stock,balances,payments,notifications,reservations,salesResults]=results;
    return {...blankData(),...commerce,operations,products,orders,captains,warehouses,stock,balances,reservations,salesResults,payments:payments.data||[],notifications:notifications.data||[]};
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
  async staffDirectory(){
    const [staff,directory]=await Promise.all([this.rpc('staff_directory'),this.rpc('team_directory')]);
    return {staff,leaders:directory.accounts};
  }
  async createStaff(request,data){
    const result=await this.client.functions.invoke('staff-create',{body:{...data,request}});
    if(result.error){
      const detail=await result.error.context?.json?.().catch(()=>null);
      throw Error(detail?.error||'تعذر إنشاء الحساب. تحقق من الاتصال ثم أعد المحاولة.');
    }
    if(!result.data?.created)throw Error('تعذر التحقق من إنشاء الحساب.');
  }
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
  async orderDetails(id){const [items,events]=await Promise.all([
    this.client.from('order_items').select('*').eq('order_id',id),
    this.client.from('order_events').select('*').eq('order_id',id).order('created_at',{ascending:false}).limit(50)
  ]);if(items.error||events.error)throw Error('تعذر تحميل تفاصيل الطلب. أعد المحاولة.');return {items:items.data||[],events:events.data||[]};}
}
