// The other orders of a phone number, counted and worded (console-number-orders.js): node --test tests/console-number-orders.test.cjs
const {test}=require('node:test'),assert=require('node:assert/strict');
const load=()=>import('../console-number-orders.js');
const row=(n,status)=>({id:'o'+n,order_no:n,status,created_at:'2026-12-0'+n+'T08:00:00Z',total:60,products:[]});
const HER={known:true,phone:'0944123456',open:2,past:{delivered:4,returned:1,cancelled:0},orders:[row(7,'in_delivery'),row(6,'delivered'),row(5,'assigned'),row(4,'returned'),row(3,'delivered')]};

const read=async here=>{const {total,coming,delivered,returned,cancelled,rows}=(await load()).otherOrders(HER,here);return [total,coming,delivered,returned,cancelled,rows.map(o=>o.order_no).join()];};

test('the order on the screen is taken out of the numbers by its own state, and the ones on their way come first',async()=>{
 assert.deepEqual(await read({id:'o7',status:'in_delivery'}),[6,1,4,1,0,'5,6,4,3']);
});

test('a delivered order on the screen is taken out of the delivered ones',async()=>{
 assert.deepEqual(await read({id:'o6',status:'delivered'}),[6,2,3,1,0,'7,5,4,3']);
});

test('an order that changed since the answer is taken out by the state the answer has for it, or one of the others would be lost',async()=>{
 assert.deepEqual(await read({id:'o7',status:'delivered'}),[6,1,4,1,0,'5,6,4,3']);
});

test('an order older than the five that come with the answer is taken out by the state it has on the screen',async()=>{
 assert.deepEqual(await read({id:'o1',status:'delivered'}),[6,2,3,1,0,'7,5,6,4,3']);
});

test('nothing is taken out for an order that is still being written',async()=>{
 assert.deepEqual(await read(null),[7,2,4,1,0,'7,5,6,4,3']);
});

test('a number never goes below nothing',async()=>{
 assert.equal((await load()).otherOrders({known:true,open:0,past:{},orders:[]},{id:'o1',status:'new'}).total,0);
});

test('a number nobody ordered with has no other orders',async()=>{
 assert.equal((await load()).otherOrders({known:false,phone:'0944123456'}).total,0);
});

test('how many, and that some have not arrived, as their number asks',async()=>{
 const {ordersOfNumber,notArrived}=await load();
 assert.deepEqual([1,2,3,10,11,100,103].map(n=>ordersOfNumber(n)),['طلب آخر بهذا الرقم','طلبان آخران بهذا الرقم','3 طلبات أخرى بهذا الرقم','10 طلبات أخرى بهذا الرقم','11 طلبًا آخر بهذا الرقم','100 طلب آخر بهذا الرقم','103 طلبات أخرى بهذا الرقم']);
 assert.deepEqual([1,2,3,11,100,103].map(n=>notArrived(n)),['طلب آخر لم يصل بعد','طلبان آخران لم يصلا بعد','3 طلبات أخرى لم تصل بعد','11 طلبًا آخر لم يصل بعد','100 طلب آخر لم يصل بعد','103 طلبات أخرى لم تصل بعد']);
 assert.equal(notArrived(1,{alone:true}),'لم يصل بعد','when the line above already said how many');
});

test('a number the server can search by is asked in its local form, and anything else is not asked',async()=>{
 const {searchable}=await load();
 for(const written of ['0944123456','+963944123456','00963 944 123 456','٠٩٤٤١٢٣٤٥٦','944123456'])assert.equal(searchable(written),'0944123456',written);
 assert.equal(searchable('0112345678'),'0112345678','a landline');
 for(const other of [null,'','09•••••456','+4915112345678','هاتف المحل'])assert.equal(searchable(other),'',String(other));
});
