// What a new order does with a known number (console-order-create.js): node --test tests/console-order-call.test.cjs
const {test}=require('node:test'),assert=require('node:assert/strict');
const load=()=>import('../console-order-create.js');

test('the line of a known customer counts her orders in correct Arabic, and an unknown number says nothing',async()=>{
 const {knownLine}=await load(),now=Date.now(),line=(delivered,days,open=0)=>knownLine({known:true,open,past:{delivered,returned:0,cancelled:0},last_order_at:new Date(now-days*864e5).toISOString()});
 assert.equal(line(1,1),'لهذا الرقم طلب سابق واحد، أمس');assert.equal(line(1,0,1),'لهذا الرقم طلبان سابقان، آخرهما اليوم');
 assert.equal(line(5,1,1),'لهذا الرقم 6 طلبات سابقة، آخرها أمس');assert.equal(line(11,1),'لهذا الرقم 11 طلبًا سابقًا، آخرها أمس');
 assert.equal(knownLine({known:false,phone:'0944123456'}),'');assert.equal(knownLine(null),'');
});
const PLACES={provinces:[{id:'p1',active:true},{id:'p2',active:true}],areas:[{id:'a1',province_id:'p1',active:true},{id:'a2',province_id:'p1',active:false},{id:'a3',province_id:'p2',active:true}]};
const HER={known:true,phone:'0944123456',name:'سمر',province_id:'p1',area_id:'a1',area:'المزة',address:'شارع 7',note:'قبل الوصول',open:0,past:{},orders:[]};

test('what is known fills the empty fields only, in the place it belongs to, and never the note',async()=>{
 const {newOrderDraft,fillFromCustomer}=await load(),fill=(draft,her)=>{const x=fillFromCustomer({...newOrderDraft('r'),phone:HER.phone,...draft},{...HER,...her},PLACES);return [x.name,x.province,x.area,x.address,x.note];};
 assert.deepEqual(fill(),['سمر','p1','a1','شارع 7','']);
 assert.deepEqual(fill({name:'أم سامر',address:'بناء 3'}),['أم سامر','p1','a1','بناء 3','']);
 assert.deepEqual(fill({province:'p1'}),['سمر','p1','a1','شارع 7',''],'the province she lives in was chosen already');
 assert.deepEqual(fill({province:'p2',area:'a3'}),['سمر','p2','a3','',''],'her old address is not written under another place');
 assert.deepEqual(fill({},{area_id:'a2'}),['سمر','p1','','شارع 7',''],'an area that is closed now is left to choose');
 assert.deepEqual(fill({},{province_id:null,area_id:null,address:null}),['سمر','','','','']);
});

test('another number takes away what the last one filled, and leaves what was edited',async()=>{
 const {newOrderDraft,fillFromCustomer,withdrawFilled}=await load(),full=fillFromCustomer({...newOrderDraft('r'),phone:HER.phone},HER,PLACES);
 const gone=change=>{const x=withdrawFilled({...full,phone:'0933000222',...change});return [x.name,x.province,x.area,x.address];};
 assert.deepEqual(gone(),['','','','']);assert.deepEqual(gone({address:'بناء 9'}),['','','','بناء 9']);
 assert.deepEqual(gone({area:'a9'}),['','p1','a9',''],'the province stays with the area that was chosen in it');
 assert.equal(withdrawFilled(full),full,'the same number keeps it');
});

test('the summary follows what has a price, and nothing else',async()=>{
 const {newOrderDraft,priceRequest,summaryState}=await load(),d={...PLACES,products:[{id:'x1',name:'وردة',active:true}]};
 const draft={...newOrderDraft('r'),province:'p1',area:'a1',lines:[{product:'x1',qty:'2',profit:'0'}]},ask=priceRequest(draft,d);
 assert.deepEqual(ask,{mode:'direct',member:null,province:'p1',area:'a1',items:[{product_id:'x1',qty:2}]});
 assert.equal(summaryState(draft,d),'wait');const ready={...draft,quote:{total:7},quoted:JSON.stringify(ask)};
 for(const change of [{note:'ن'},{name:'سمر'},{phone:'0944'},{address:'شارع'}])assert.equal(summaryState({...ready,...change},d),'ready');
 assert.equal(summaryState({...ready,area:'a2'},d),'wait');assert.equal(summaryState({...ready,lines:[{product:'x1',qty:'',profit:'0'}]},d),'short');
 assert.equal(summaryState({...draft,failed:{key:JSON.stringify(ask),message:'خطأ'}},d),'failed');
});

test('a search for a product puts the one whose code or name it is first',async()=>{
 const {pickRows}=await import('../console-picker.js'),items=[{id:1,name:'ماسك كريم الورد'},{id:2,name:'كريم الورد الدمشقي'},{id:3,name:'كريم الورد',barcode:'621001'},{id:4,name:'زيت'}],ids=typed=>pickRows(items,p=>[p.name,p.barcode],typed).map(p=>p.id);
 assert.deepEqual(ids('كريم الورد'),[3,2,1]);assert.deepEqual(ids('٦٢١٠٠١'),[3]);assert.deepEqual(ids(''),[1,2,3,4]);assert.deepEqual(ids('صابون'),[]);
});

test('an order that is still running is not called a past one',async()=>{
 const {knownLine}=await load(),line=(delivered,open)=>knownLine({known:true,open,past:{delivered,returned:0,cancelled:0},last_order_at:new Date(Date.now()-864e5).toISOString()});
 assert.equal(line(0,1),'لهذا الرقم طلب واحد، أمس');assert.equal(line(0,2),'لهذا الرقم طلبان، آخرهما أمس');assert.equal(line(1,1),'لهذا الرقم طلبان سابقان، آخرهما أمس');
});
