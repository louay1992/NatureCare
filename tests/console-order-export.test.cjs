// The console asks for the orders' Excel file 500 orders at a time (20261224023000_order_export_pages.sql).
const {test}=require('node:test');
const assert=require('node:assert/strict');

test('the orders file is asked for in pages and joined, and an order that leaves the filter meanwhile hides no other',async()=>{
 const {ConsoleBackend}=await import('../console-data.js');
 const all=Array.from({length:1100},(_,i)=>({id:'o'+i,created_at:'t'+(9999-i),order_no:i})),asked=[];
 let open=all;
 const backend=new ConsoleBackend({rpc:async(name,args)=>{asked.push([name,args.p_limit,args.p_after_at,args.p_after_id]);
  const rest=args.p_after_id?open.filter(o=>o.created_at<args.p_after_at):open.slice(args.p_offset),orders=rest.slice(0,args.p_limit),total=open.length;
  open=all.filter(o=>o.id!=='o100');   // assigned while the file is being made
  return {data:{total,truncated:rest.length>args.p_limit,orders,items:orders.map(o=>({order_no:o.order_no,qty:1}))},error:null};}});
 const file=await backend.orderExport({});
 assert.deepEqual([file.truncated,file.orders.map(o=>o.id),file.items.length],[false,all.map(o=>o.id),1100]);
 assert.deepEqual(asked,[[null,null],['t9500','o499'],['t9000','o999']].map(at=>['admin_order_export',500,...at]));
});
