const assert=require('node:assert/strict');
const {createPlusFixture}=require('./review-plus.cjs');
const labels={delivery_min:'توصيل بشرط المنتجات',gift_min:'هدية مع المشتريات',product_delivery:'منتج وتوصيل كاملان',invoice_percent:'خصم نسبة بحد فاتورة',product_amount:'مبلغ لمنتج غالٍ',product_credit:'قسيمة منتج من الرصيد'};
function createRewardVouchersFixture(statement){
 const base=createPlusFixture(statement);base.mode='ok';
 const rows=Object.entries(labels).map(([kind,title],n)=>({id:'rv-'+n,kind,title,value:kind==='invoice_percent'?10:100000,product_name:'سيروم الورد',state:'active',issued_at:new Date().toISOString(),expires_at:new Date(Date.now()+864000000).toISOString(),terms:{version:1,valid_days:10,channels:kind==='product_delivery'||kind==='product_credit'?['personal']:['personal','customer'],min_products:500000,max_invoice:500000,min_unit:500000,product_id:'p1',units:1,provinces:['pr1']}}));
 const state={...base,rows,claims:[],failClaim:true};
 state.route=(r,u,j)=>{
 const name=u.pathname.split('/').pop();
 if(name==='marketer_reward_vouchers'){j(rows);return true;}
 if(name==='marketer_reward_delivery_context'){j({provinces:[{id:'pr1',name:'دمشق'}],areas:[{id:'a1',name:'المزة',province_id:'pr1'}]});return true;}
 if(name==='marketer_reward_product_claim'){
  const p=JSON.parse(r.request().postData()||'{}');state.claims.push(p);
  if(state.failClaim){state.failClaim=false;j({message:'انقطع الاتصال بعد تأكيد الجائزة؛ أعيدي التحقق بنفس القسيمة'},500);return true;}
  rows.find(v=>v.id===p.p_voucher).state='used';rows.find(v=>v.id===p.p_voucher).claim_id=p.p_voucher;
  j({claim_id:p.p_voucher,stage:'with_captain',reward_units:1,delivery_fee:5000});return true;
 }
 return base.route(r,u,j);
 };return state;
}
async function runRewardVouchersReview({page,shot,fixture}){
 const button=name=>page.getByRole('button',{name,exact:true});const tab=name=>page.getByRole('tab',{name,exact:true});
 await page.getByRole('textbox',{name:'رقم الموبايل',exact:true}).fill('0912345678');
 await page.getByRole('textbox',{name:'كلمة المرور',exact:true}).fill('good');await button('تسجيل الدخول').click();
 await page.getByRole('heading',{name:'أهلاً ليلى',exact:true}).waitFor();
 if(process.env.DESIGN_THEME==='night'||process.env.DESIGN_TEXT_SIZE==='larger'){
  await tab('حسابي').click();await button('مظهر التطبيق').click();
  if(process.env.DESIGN_THEME==='night')await page.getByRole('radio',{name:'ليلي',exact:true}).click();
  if(process.env.DESIGN_TEXT_SIZE==='larger')await page.getByRole('radio',{name:'أكبر',exact:true}).click();
  await button('مراجعة التغييرات').click();await button('اعتماد المظهر').click();
  await page.getByRole('heading',{name:'مظهر التطبيق',exact:true}).waitFor({state:'hidden'});
 }
 await tab('حسابي').click();await button('NatureCare Plus').click();await page.getByTestId('plus-mark').waitFor();
 await tab('قسائمي').click();await page.getByTestId('reward-vouchers').getByText('قسائمي',{exact:true}).waitFor();
 for(const title of Object.values(labels))await page.getByText(title,{exact:true}).waitFor();
 assert.ok(await page.getByText('لا يمكن استخدامها في طلب يحتوي على عروض منتجات.',{exact:false}).count()>=6);
 await shot('reward-vouchers-list');
 await button('اطلبي استلام الجائزة').click();
 await page.getByRole('textbox',{name:'اسم المستلمة',exact:true}).fill('ليلى الاختبار');
 await page.getByRole('textbox',{name:'رقم موبايل المستلمة',exact:true}).fill('0933123456');
 // The shared picker searches provinces and areas; no custom address enumeration.
 await button('اختاري المحافظة').click();await button('دمشق').click();
 await page.getByRole('radio',{name:'المزة',exact:true}).click();
 await page.getByRole('textbox',{name:'عنوان الاستلام',exact:true}).fill('المزة شارع الحديقة بناء 5');
 await shot('reward-voucher-product-form');
 await button('تأكيد طلب الاستلام المجاني').click();
 await page.getByText('تعذّر الاتصال بالنظام. تحققي من الإنترنت وأعيدي المحاولة.',{exact:true}).waitFor();
 await button('تأكيد طلب الاستلام المجاني').click();
 await page.getByRole('textbox',{name:'اسم المستلمة',exact:true}).waitFor({state:'hidden'});
 assert.equal(fixture.claims.length,2);assert.deepEqual(fixture.claims[1],fixture.claims[0]);
 await page.getByText('طلب الاستلام مسجل في «استبدالاتي».',{exact:true}).waitFor();
 await shot('reward-voucher-used');
 console.log('six reward voucher list and immutable product claim retry passed');
}
module.exports={createRewardVouchersFixture,runRewardVouchersReview};
