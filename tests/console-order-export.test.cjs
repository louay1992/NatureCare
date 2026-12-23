// The console asks for the orders' Excel file 500 orders at a time (20261224023000_order_export_pages.sql).
const {test}=require('node:test');
const assert=require('node:assert/strict');

test('the orders file is asked for in pages and joined, an order that slipped to the next page once',async()=>{
 const {ConsoleBackend}=await import('../console-data.js');
 const all=Array.from({length:1100},(_,i)=>({id:'o'+i,order_no:i})),asked=[];
 const backend=new ConsoleBackend({rpc:async(name,args)=>{asked.push([name,args.p_limit,args.p_offset]);
  const from=args.p_offset&&args.p_offset-1,orders=all.slice(from,args.p_offset+args.p_limit);
  return {data:{total:1100,truncated:args.p_offset+args.p_limit<1100,orders,items:orders.map(o=>({order_no:o.order_no,qty:1}))},error:null};}});
 const file=await backend.orderExport({});
 assert.deepEqual(asked,[0,500,1000].map(at=>['admin_order_export',500,at]));
 assert.deepEqual([file.total,file.truncated,file.orders.map(o=>o.id),file.items.length],[1100,false,all.map(o=>o.id),1100]);
});
