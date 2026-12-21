const {test}=require('node:test')
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {join}=require('node:path')
const view=import('../console-nature-ai.js')
const sample={
  config:{enabled:false,revision:1,provider:'simulation',model:'simulation',providerEnabled:false,skills:[]},
  facts:[],metrics:[],comparison:null,previous:false,
}

test('lab is a lazy owner-only preview section; the ordinary console cannot grant it',async()=>{
  const {ROUTES,SECTION_ROUTES,catchUpOnArrival}=await import('../console-model.js')
  const {organize}=await import('../console-presentation.js')
  const lab=([key])=>key==='nature-ai'
  assert.equal(ROUTES.some(lab)||SECTION_ROUTES.some(lab),false)
  assert.equal(organize([...ROUTES,['nature-ai']]).find(([,r])=>r.some(lab))[0],'النظام')
  assert.equal(catchUpOnArrival('orders','nature-ai',{stale:true,loaded:true,isOwner:true}),false)
  const read=name=>readFileSync(join(__dirname,'..',name),'utf8')
  assert.match(read('console-app.js'),/DELIVERY_CONFIG\.preview===true&&DELIVERY_CONFIG\.appOrigin===location\.origin/)
  assert.match(read('console-app.js'),/state\.isOwner&&state\.route==='nature-ai'&&canRead\('nature-ai'\)/)
  assert.match(read('scripts/build-web.cjs'),/'console-nature-ai.js','console-nature-ai.css'/)
})

test('settings only submit permitted fields; external model IDs cannot be tokens or URLs',async()=>{
  const {labPatch}=await view
  const form=new FormData()
  for(const name of ['enabled','imagesEnabled','roles','lab.simulate','unregistered.skill','accounts'])form.set(name,'on')
  assert.deepEqual(labPatch(form),{enabled:true,provider:'simulation',model:'simulation',providerEnabled:false,imagesEnabled:false,skills:['lab.simulate']})
  form.set('provider','openai')
  for(const value of ['','https://invalid.test','sk-placeholder','a b','simulation','x'.repeat(65)]){
    form.set('model',value)
    assert.equal(labPatch(form),null)
  }
  form.set('model','model.test-v1')
  assert.equal(labPatch(form).model,'model.test-v1')
})

test('the approval form shows the exact server claim and origin, never labels unknown facts as trusted',async()=>{
  const {labView}=await view
  const {FACTS}=await import('../supabase/functions/nature-ai/policy.ts')
  const facts=[...Object.keys(FACTS),'__proto__','<img src=x>'].map(id=>({id,approved:false,version:1}))
  const html=labView({...sample,facts},()=>'')
  for(const {sourceId,claim} of Object.values(FACTS)){
    assert.ok(html.includes(claim))
    assert.ok(html.includes(sourceId))
  }
  assert.equal(html.match(/data-lab="approve"/g).length,Object.keys(FACTS).length)
  assert.ok(!html.includes('<img'))
  for(const action of ['read','simulate','check','checkpoint','fault','rollback'])
    assert.match(html,new RegExp('data-lab="'+action+'"[^>]*disabled'))
})

test('paused skills cannot run; measured, estimated and unavailable cost stay distinct by version',async()=>{
  const {labView}=await view
  const metrics=['unknown','measured','estimated'].map((costKind,i)=>({
    skill:'lab.simulate',version:'<img>'+i,attempts:4,correct:3,failed:1,accuracy:.75,costKind,costMicros:1000,
  }))
  const html=labView({...sample,config:{...sample.config,enabled:true,skills:['lab.simulate']},
    previous:true,comparison:{passed:true,decision:'pause'},paused:['lab.simulate'],metrics},()=>'')
  assert.match(html,/إيقاف تلقائي/)
  assert.match(html,/data-lab="simulate"[^>]*disabled/)
  assert.match(html,/data-lab="checkpoint"[^>]*disabled/)
  for(const phrase of ['الكلفة مقاسة','الكلفة تقديرية','الكلفة غير متاحة'])assert.ok(html.includes(phrase))
  assert.ok(!html.includes('<img'))
})

test('a dropped response only permits an explicit receipt check with the same operation ID',async t=>{
  const {createNatureLab}=await view
  const events={},calls=[]
  const panel={querySelector:()=>null,querySelectorAll:()=>[]}
  const note={classList:{toggle(){}},focus(){}}
  const root={firstChild:note,lastChild:panel,setAttribute(){},removeAttribute(){},replaceChildren(){},
    addEventListener(key,fn){events[key]=fn}}
  const original=globalThis.document
  t.after(()=>{if(original)globalThis.document=original;else delete globalThis.document})
  globalThis.document={createElement:()=>root}
  const client={functions:{invoke:async(name,{body})=>{
    calls.push(body)
    if(body.action==='run')throw Error('lost response')
    if(body.action==='status')return {data:{ok:true,state:'succeeded',operationId:body.operationId}}
    return {data:{ok:true,...sample,config:{...sample.config,enabled:true,skills:['lab.simulate']}}}
  }}}
  const lab=createNatureLab({client,bloom:()=>'',verifyAccess:async()=>true,verifyOwner:async()=>true})
  const click=async lab=>{events.click({target:{closest:()=>({dataset:{lab}})}});await new Promise(setImmediate)}
  await lab.reload()
  await click('simulate')
  assert.match(panel.innerHTML,/data-lab="status"/)
  assert.deepEqual(calls.map(x=>x.action),['overview','run'])
  await click('status')
  assert.deepEqual(calls.map(x=>x.action),['overview','run','status','overview'])
  assert.equal(calls[1].operationId,calls[2].operationId)
  assert.doesNotMatch(panel.innerHTML,/data-lab="status"/)
  lab.destroy()
  await lab.reload()
  assert.equal(calls.length,4)
})

test('dashboard production controls show the two authorized roles without lab or billing controls',async()=>{
  const {webSettings}=await view
  const rendered=webSettings({config:{enabled:true,roles:['supervisor'],revision:4},units:{marketer:20,supervisor:600},paused:[]})
  assert.match(rendered,/name="supervisor" checked/)
  assert.doesNotMatch(rendered,/name="marketer" checked|provider|billing|data-lab="simulate"/)
  assert.match(rendered,/data-lab="stop"/)
  assert.match(readFileSync(join(__dirname,'..','console-app.js'),'utf8'),/dashboard\.nature-care\.net'[\s\S]{1,60}إعدادات زَهرة ووَردة/)
})
