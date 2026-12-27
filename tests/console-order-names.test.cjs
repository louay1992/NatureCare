// Two numbers, two names: «جديد» is every new order, «بلا كابتن» only the new ones no captain has. Home once showed
// «بانتظار الإسناد 0» above «جديد / بانتظار الإسناد 13» (finding 45 of the December review).
const test=require('node:test');
const assert=require('node:assert/strict');

test('an order nobody has is «بلا كابتن» in the list, its filters, the search and on the home page',async()=>{
 const {blankData,orderState}=await import('../console-model.js');
 const {STATUS_META,QUICK_VIEWS}=await import('../console-orders.js');
 const {orderShortcut}=await import('../console-presentation.js');
 const {homePage}=await import('../console-home.js');
 const order={id:'o1',order_no:1,status:'new',order_source:'marketer_app',created_at:'2026-12-20T10:00:00Z'};
 const home=homePage({data:{...blankData(),orders:[order,{...order,id:'o2',captain_id:'c1'}],operations:{waiting_count:1}},loaded:true,trends:{}});
 assert.deepEqual({
  row:orderState(order)[0],badge:STATUS_META.waiting[0],view:QUICK_VIEWS[0][1],search:orderShortcut('بلا كابتن',[])?.title,
  today:/بلا كابتن 1/.test(home),stage:/<span>جديد<\/span><b>2<\/b>/.test(home),task:/طلب واحد بلا كابتن/.test(home),old:/بانتظار الإسناد/.test(home),
 },{row:'بلا كابتن',badge:'بلا كابتن',view:'بلا كابتن',search:'طلبات بلا كابتن',today:true,stage:true,task:true,old:false},'one name for each number');
});
