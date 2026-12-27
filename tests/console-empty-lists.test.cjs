// An empty list says which of three things it is (noRows, console-views.js): the feature is off, nothing exists yet, or the
// search and the filters hide every record. Each case offers its own way on.
const test=require('node:test'),assert=require('node:assert/strict');
const views=()=>import('../console-views.js');
const said=html=>html.replace(/<svg.*?<\/svg>/g,'').replace(/<[^>]+>/g,'|').replace(/\|+/g,'|').replace(/^\||\|$/g,'');

test('an empty list tells a feature that is off, a list that has not started and a search without results apart',async()=>{
 const {noRows,clearButton}=await views();
 const list={off:'',on:'<button data-action="switch">الإعدادات</button>',clear:clearButton('list-clear','stock'),title:'لا أصناف بعد',text:'تدخل الكميات بفاتورة.',add:'<button data-action="add">فاتورة جديدة</button>'};
 const [none,filtered,off]=[noRows(list),noRows({...list,filtered:true}),noRows({...list,off:'لا يرسل الكباتن قبل التفعيل.'})];
 assert.equal(said(none),'لا أصناف بعد|تدخل الكميات بفاتورة.|فاتورة جديدة');
 assert.equal(said(filtered),'لا نتائج مطابقة|لا شيء يطابق البحث أو الفلاتر المختارة.|مسح البحث والفلاتر');
 assert.match(filtered,/data-action="list-clear" data-value="stock"/);
 assert.equal(said(off),'غير مفعّل|لا يرسل الكباتن قبل التفعيل.|الإعدادات');
 // A search over a feature that is off still finds nothing because of the search: older records may be there.
 assert.match(said(noRows({...list,off:'متوقف',filtered:true})),/^لا نتائج مطابقة/);
});

test('the peer transfers say that they are off, that none was sent yet or that the filters hide them',async()=>{
 const {blankPeerTransfers,peerTransferPage}=await import('../console-peer-transfers.js');
 const page=(settings,filters={})=>{
  const peerTransfers=Object.assign(blankPeerTransfers(),{settings});
  peerTransfers.stock.result={rows:[],total:0,stats:{}};Object.assign(peerTransfers.stock.filters,filters);
  return /<div class="empty">.*?<\/div>/s.exec(peerTransferPage({route:'peer-stock',peerTransfers,data:{provinces:[],captains:[]}}))[0];
 };
 assert.match(page({stock_enabled:false,cash_enabled:true}),/غير مفعّل[\s\S]*data-action="peer-settings"/);
 assert.match(page({stock_enabled:true,cash_enabled:false}),/لا عمليات بعد/);
 assert.match(page({stock_enabled:true,cash_enabled:false},{search:'سامي'}),/لا نتائج مطابقة[\s\S]*data-action="peer-clear"/);
});
