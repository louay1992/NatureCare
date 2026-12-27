// The other orders of a phone number, counted and worded (console-number-orders.js): node --test tests/console-number-orders.test.cjs
const {test}=require('node:test'),assert=require('node:assert/strict');
const load=()=>import('../console-number-orders.js');
const row=(n,status)=>({id:'o'+n,order_no:n,status,created_at:'2026-12-0'+n+'T08:00:00Z',total:60,products:[]});
const HER={known:true,phone:'0944123456',open:2,past:{delivered:4,returned:1,cancelled:0},orders:[row(7,'in_delivery'),row(6,'delivered'),row(5,'assigned'),row(4,'returned'),row(3,'delivered')]};

test('the order on the screen is taken out of the numbers by its own state, and the ones on their way come first',async()=>{
 const {otherOrders}=await load(),read=here=>{const {total,coming,delivered,returned,cancelled,rows}=otherOrders(HER,here);return [total,coming,delivered,returned,cancelled,rows.map(o=>o.order_no).join()];};
 assert.deepEqual(read({id:'o7',status:'in_delivery'}),[6,1,4,1,0,'5,6,4,3']);
});
