// A search with no result leads somewhere: the message itself holds the button that takes the search and the filters off.
const test=require('node:test'),assert=require('node:assert/strict');
const load=()=>import('../console-views.js');

test('the button inside «لا نتائج مطابقة» says that it clears the search as well as the filters',async()=>{
 const {clearButton,noRows}=await load();
 const html=noRows({filtered:true,clear:clearButton('list-clear','audit'),title:'لا سجلات بعد'});
 assert.match(html,/لا نتائج مطابقة/);
 assert.match(html,/<button[^>]*data-action="list-clear"[^>]*data-value="audit"[^>]*>.*<span>مسح البحث والفلاتر<\/span>/s);
});
