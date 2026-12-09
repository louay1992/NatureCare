const test=require('node:test');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');

test('plain browser phone policy is generated from the same native and Edge source',async()=>{
 execFileSync(process.execPath,['scripts/sync-syrian-mobile.cjs','--check'],{cwd:require('node:path').resolve(__dirname,'..'),stdio:'pipe'});
 const phone=await import('../syrian-mobile.js');
 for(const raw of ['0941234567','٠٩٤١٢٣٤٥٦٧','+963 941-234-567','+٩٦٣ ٩٤١-٢٣٤-٥٦٧'])
  assert.equal(phone.validateSyrianMobile(raw).canonical,'+963941234567');
});

test('console new-customer payloads normalize without hiding malformed input',async()=>{
 const {draftPayload,newOrderDraft}=await import('../console-order-create.js');
 const draft={...newOrderDraft('test-request'),province:'p',area:'a',name:'زبون اختبار',phone:'',address:'عنوان اختبار',lines:[{product:'p',qty:'1',profit:'0'}]};
 for(const raw of ['0941234567','٠٩٤١٢٣٤٥٦٧','+963 941-234-567','+٩٦٣ ٩٤١-٢٣٤-٥٦٧'])
  assert.equal(draftPayload({...draft,phone:raw},{products:[]}).customer.phone,'0941234567');
 for(const raw of ['09412a34567','094123456','09412345678','0911234567','7654321490']){
  const result=draftPayload({...draft,phone:raw},{products:[]});
  assert.equal(result.field,'phone');assert.ok(result.error);
 }
});
