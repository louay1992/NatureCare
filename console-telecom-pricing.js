// Preview only. The RPC recalculates every amount from its own catalog.
// Keep the catalog's price as a decimal string right up to the SYP rounding boundary.
const digits=value=>String(value??'').trim().replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)%16)).replace(/٫/g,'.');
const guard=(ok,reason)=>{if(!ok)throw Error(reason);};
const ratio=s=>{
 const [whole,fraction='']=s.split('.');
 return [BigInt(whole+fraction),10n**BigInt(fraction.length)];
};
export function priceRule(d,service){
 const {catalog,rules}=d.pricing;
 const product=catalog?.[service],rule=rules?.find(r=>r.service===service);
 return {service,product,rule,currency:product?.currency,face:product?.face_per_unit,unit:d.pricing.units?.[service]};
}
export function autoPrice(form,{service,product,rule,currency,face}){
 const fx=currency==='SYP'?'1':digits(form.fx),rate=digits(form.rate),unit=String(product?.price),increment=digits(form.step);
 guard(/^\d{1,8}(?:\.\d{1,6})?$/.test(fx)&&+fx>0&&+fx<=10000000,'يلزم إدخال سعر صرف موجب حتى 10,000,000 وبست منازل عشرية كحد أقصى.');
 guard(/^\d{1,4}(?:\.\d{1,2})?$/.test(rate)&&+rate<=1000,'يلزم إدخال نسبة بين 0 و1000 بمنزلتين عشريتين كحد أقصى.');
 guard(/^\d{1,6}$/.test(increment)&&+increment>=1&&+increment<=100000,'يلزم اختيار وحدة تقريب صحيحة بين 1 و100,000 ل.س.');
 const [r,scale]=ratio(rate),bps=Number(r*100n/scale),step=+increment;
 const parts=digits(form.quantities).split(/(?:\s*[,،]\s*|\s+)/);
 guard(parts.length<=30&&parts.every(x=>/^\d{1,4}$/.test(x)),'يلزم الإدخال من كمية واحدة إلى 30 كمية، والفصل بينها بفاصلة أو مسافة.');
 const quantities=parts.map(Number).sort((a,b)=>a-b);
 guard(new Set(quantities).size===quantities.length,'يلزم حذف الكميات المكررة.');
 guard(/^\d+(?:\.\d{1,12})?$/.test(unit)&&+unit>0,'يلزم تحديث الأسعار من المزوّد ثم إعادة المحاولة.');
 guard(quantities[0]>=Math.max(product.min,1)&&quantities.at(-1)<=Math.min(product.max,5000),
  'إدخال كميات صحيحة بين '+product.min+' و'+product.max+'.');
 const [u,v]=ratio(unit),[f,g]=ratio(fx),den=v*g;
 const rows=quantities.map(quantity=>{
  const cost=Number((u*f*BigInt(quantity)*2n+den)/(den*2n));
  const quote=previewPrice(cost,bps,step,service);
  guard(quote,'تعذّر تسعير الكمية '+quantity+'. يلزم التحقق من سعر الصرف والتقريب حتى يغطي السعر الكلفة.');
  return {quantity,cost,...quote,amount:face?quantity*face:null};
 });
 return {payload:{service,fx,bps,step,quantities,version:rule?.version??null,enabled:true,expected_price:unit,currency:currency??null,face_per_unit:face??null},rows};
}
export function previewPrice(c,b,s,service){
 if(![c,b,s].every(Number.isSafeInteger)||c<1||c>9999999999||b<0||b>100000||s<1||s>100000)return null;
 const raw=c*(10000+b);
 const upward=service==='syriatel_bill'||service==='mtn_bill';
 const price=Math.floor((raw+(upward?10000*s-1:5000*s))/(10000*s))*s;
 return price>=c&&price<=9999999999?{price,profit:price-c,raw:raw/10000}:null;
}
