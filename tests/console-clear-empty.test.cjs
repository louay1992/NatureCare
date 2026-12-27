// A search with no result leads somewhere: the message itself holds the button that takes the search and the filters off.
const test=require('node:test'),assert=require('node:assert/strict');
const load=()=>import('../console-views.js');

test('the button inside «لا نتائج مطابقة» says that it clears the search as well as the filters',async()=>{
 const {clearButton,noRows}=await load();
 const html=noRows({filtered:true,clear:clearButton('list-clear','audit'),title:'لا سجلات بعد'});
 assert.match(html,/لا نتائج مطابقة/);
 assert.match(html,/<button[^>]*data-action="list-clear"[^>]*data-value="audit"[^>]*>.*<span>مسح البحث والفلاتر<\/span>/s);
});

test('the closed rounds of a captain without any offer the way back to all captains',async()=>{
 const {roundsPage}=await import('../console-captain-ops.js');
 const page=captain=>roundsPage({data:{captains:[{id:'c1',name:'كابتن'}]},captainOps:{rounds:{status:'submitted',captain,offset:0,result:{open:0,rows:[]}}}});
 assert.match(page('c1'),/لا نتائج مطابقة.*data-action="ops-clear".*مسح البحث والفلاتر/s);
 assert.match(page(''),/لا جولات هنا/);
 assert.doesNotMatch(page(''),/ops-clear/);
});

test('an automatic list of products with nothing in it leads back to all products',async()=>{
 const {catalogueResults,blankCatalogue}=await import('../console-catalogue.js');
 const st=blankCatalogue();st.filters.rank='popular';
 st.data={products:[{id:'p1',name:'صابون',price:1,cost:1,issues:[],status:'draft'}],collections:[],rankings:{new_days:30,new_count:20,popular_days:30,popular_count:12}};
 const {html}=catalogueResults({data:{categories:[],products:[]},catalogue:st});
 assert.match(html,/لا منتجات في «الأكثر طلبًا» الآن.*data-action="list-clear" data-value="products".*مسح البحث والفلاتر/s);
});
