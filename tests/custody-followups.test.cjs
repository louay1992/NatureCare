const {test}=require('node:test'),assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');
test('custody difference casework is versioned, permissioned and independent of financial snapshots',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');const db=new PGlite();
 const full='case-full@test',writer='case-writer@test',reader='case-reader@test',denied='case-denied@test',cap=id(9901),order=id(9902),report=id(9903);
 const q=async(sql,args=[])=>{await db.exec('savepoint case_query');try{const v=Object.values((await db.query(sql,args)).rows[0])[0];await db.exec('release savepoint case_query');return v;}catch(e){await db.exec('rollback to savepoint case_query;release savepoint case_query');throw e;}};
 const root=async()=>{await db.exec('reset role');await q("select set_config('request.jwt.claims','{}',false)");};
 const as=async email=>{await db.exec('reset role;set role authenticated');await q("select set_config('request.jwt.claims',$1,false)",[claims(email)]);};
 let currency,key,due;
 const read=(r=report,k=key,off=0)=>q('select admin_custody_followup($1,$2,$3,$4,$5)',[r,cap,currency,k,off]);
 const save=(n,action,revision=0,opts={})=>q('select admin_custody_followup_save($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[id(n),opts.report||report,cap,currency,opts.key||key,action,revision,opts.assignee??(action==='save'?userId(writer):null),opts.due??(action==='save'?due:null),opts.note??(action==='save'?'متابعة مصدر التحصيل':'ملاحظة موثقة للمراجعة')]);
 const capture=async r=>{await as(full);await q('select admin_custody_audit_request($1)',[r]);await root();await q('select naturecare_private.custody_audit_tick()');};
 const scoped=async(name,fn)=>t.test(name,async()=>{await root();await db.exec('savepoint case_test');try{await fn();}finally{await db.exec('rollback to savepoint case_test;release savepoint case_test');await root();}});
 try{
  await bootstrap(db);for(const email of[full,writer,reader,denied])await seedAccount(db,email);
  await db.query(`insert into admins(email,auth_user_id,name,perms)values($1,$2,'المدير',null),($3,$4,'مسؤول المتابعة',array['console:custody-reconciliation:write']),($5,$6,'قارئ',array['console:custody-reconciliation:read']),($7,$8,'مختلف',array['console:finance:write'])`,[full,userId(full),writer,userId(writer),reader,userId(reader),denied,userId(denied)]);
  await db.exec(`insert into captains(id,name,email)values('${cap}','كابتن المتابعة','casecap@test');alter table orders disable trigger captain_sale_transition;
   insert into orders(id,customer_name,customer_phone,captain_id,status,items_total,list_total,total,owed_amount,delivered_at,order_source)values('${order}','مستلم','0933123450','${cap}','delivered',10,10,10,10,now(),'captain_sale');
   update naturecare_private.custody_entries set amount=8 where order_id='${order}';
   create schema if not exists cron;create table if not exists cron.job(jobname text,active boolean,command text);insert into cron.job values('naturecare-custody-audit',true,'set statement_timeout=''55s''; select naturecare_private.custody_audit_tick()');begin;`);
  currency=await q('select naturecare_private.currency_label()');due=await q('select naturecare_private.today()::text');await capture(report);key='order:'+order;
  await scoped('source and view-only differences are addressable; matched or invented keys cannot become cases',async()=>{
   await as(reader);assert.equal((await read()).observation.issue.reason,'amount_mismatch');assert.equal((await read(report,'@operational')).observation.issue.reason,'operational_mismatch');
   await assert.rejects(read(report,'invented'),/غير موجود/);await as(full);await assert.rejects(save(9910,'save',0,{key:'invented'}),/غير موجود/);
   assert.equal((await q("select admin_custody_followup_assignees('')")).rows.length,0);assert.equal((await q("select admin_custody_followup_assignees('مسؤول')")).rows[0].id,userId(writer));
  });
  await scoped('readers and unrelated accounts cannot write or enumerate assignees; private tables stay inaccessible',async()=>{
   for(const role of['anon','authenticated']){await db.exec('reset role;set role '+role);await q("select set_config('request.jwt.claims','{}',false)");await assert.rejects(read());await assert.rejects(q('select count(*)from naturecare_private.custody_audit_cases'),/permission denied/);}
   for(const who of[reader,denied]){await as(who);await assert.rejects(save(9911,'save'),{code:'PT403'});await assert.rejects(q("select admin_custody_followup_assignees('مسؤول')"),{code:'PT403'});}
   await as(denied);await assert.rejects(read(),{code:'PT403'});await as(reader);assert.ok((await read()).observation);
  });
  await scoped('assignment requires an eligible existing account and valid Damascus due date',async()=>{
   await as(full);await assert.rejects(save(9912,'save',0,{assignee:userId(reader)}),/مخوّل/);
   await assert.rejects(save(9913,'save',0,{due:'2000-01-01'}),/موعدًا/);
   const r=await save(9914,'save');assert.equal(r.case.status,'open');assert.equal(r.case.assigned_to,userId(writer));assert.equal(r.case.due_date,due);
   await assert.rejects(save(9915,'review',1,{note:' '}),/ملاحظة/);assert.equal((await read()).case.revision,1);
  });
  await scoped('lost acknowledgements replay one immutable event and UUID reuse for different operations is refused',async()=>{
   await as(full);const a=await save(9916,'save'),b=await save(9916,'save');assert.deepEqual(a,b);assert.equal((await read()).events.length,1);
   await assert.rejects(save(9916,'save',0,{note:'نص مختلف'}),/مختلفة/);await as(writer);await assert.rejects(save(9916,'save'),/مختلفة/);
   await as(full);await save(9917,'start',1);await assert.rejects(save(9918,'note',1),{code:'PT409'});
  });
  await scoped('review and reopening preserve actor, note, timing and before/after history without changing money or capture',async()=>{
   await root();const before=await q('select payload from naturecare_private.custody_audit_runs where id=$1',[report]),money=await q('select jsonb_agg(to_jsonb(e)order by seq)from naturecare_private.custody_entries e');
   await as(full);await save(9920,'save');await as(writer);await save(9921,'start',1);const done=await save(9922,'review',2);
   assert.equal(done.case.status,'reviewed');assert.equal(done.case.reviewed_by,userId(writer));assert.ok(done.case.reviewed_at);
   await assert.rejects(save(9923,'save',3),/أعد فتح/);await save(9924,'reopen',3);const current=await read();assert.equal(current.case.status,'open');assert.equal(current.case.reviewed_by,null);assert.equal(current.events.length,4);assert.equal(current.events[1].after_state.reviewed_by,userId(writer));
   await root();assert.deepEqual(await q('select payload from naturecare_private.custody_audit_runs where id=$1',[report]),before);assert.deepEqual(await q('select jsonb_agg(to_jsonb(e)order by seq)from naturecare_private.custody_entries e'),money);
  });
  await scoped('the same reference reuses one case across reports; changed evidence invalidates a prior acknowledgement',async()=>{
   await as(full);await save(9930,'save');await save(9931,'review',1);await root();await db.query('update naturecare_private.custody_entries set amount=9 where order_id=$1',[order]);await capture(id(9932));
   await as(full);const newer=await read(id(9932));assert.equal(newer.case.evidence_changed,true);assert.equal(newer.case.effective_status,'needs_review');
   const list=await q("select admin_custody_followup_list(null,'needs_review')");assert.equal(list.rows.length,1);
   await assert.rejects(save(9933,'review',2,{report:id(9932)}),/الدليل/);await assert.rejects(save(9937,'review',2),/أحدث/);await save(9934,'reopen',2,{report:id(9932)});
   await assert.rejects(save(9935,'reopen',3),/الأحدث/);await save(9936,'review',3,{report:id(9932)});assert.equal((await read(id(9932))).case.status,'reviewed');
   await root();assert.equal(await q('select count(*)from naturecare_private.custody_audit_cases'),1);
  });
  await scoped('material source facts invalidate review even when the numeric evidence stays equal',async()=>{
   const currencyKey='currency:review',first=id(10301),second=id(10302);
   await root();
   // Model a completed capture with an incomparable currency issue, as emitted by the report algorithm.
   const payload=await q('select payload from naturecare_private.custody_audit_runs where id=$1',[report]);
   const account=payload.captains.find(c=>c.captain_id===cap&&c.currency===currency);
   account.issues=[{key:currencyKey,family:'currency',ref:'review',reason:'currency_review',expected:null,actual:'0',gap:null,entry_count:0,first_seq:null,last_seq:null,facts:{current_currency:'ل.س'},postings:[]}];
   const put=async(r,at)=>{payload.as_of=at;return db.query("insert into naturecare_private.custody_audit_runs(id,trigger,scheduled_for,status,requested_at,completed_at,payload) values($1,'scheduled',$2,'completed',$2,$2,$3)",[r,at,payload]);};
   await put(first,'2090-01-01T10:00:00Z');await as(full);await save(10303,'save',0,{report:first,key:currencyKey});await save(10304,'review',1,{report:first,key:currencyKey});
   await root();account.issues[0].facts.current_currency='EUR';await put(second,'2090-01-01T11:00:00Z');await as(full);
   const changed=await read(second,currencyKey);assert.equal(changed.case.basis_matches,false);assert.equal(changed.case.evidence_changed,true);assert.equal(changed.case.effective_status,'needs_review');
   assert.equal((await q("select admin_custody_followup_list(null,'needs_review')")).rows.length,1);
   await assert.rejects(save(10305,'review',2,{report:first,key:currencyKey}),/أحدث/);
   await save(10306,'reopen',2,{report:second,key:currencyKey});await save(10307,'review',3,{report:second,key:currencyKey});assert.equal((await read(second,currencyKey)).case.status,'reviewed');
  });
  await scoped('overdue and mine filters are operational; a vanished discrepancy is never auto-settled',async()=>{
   await as(full);await save(9940,'save');await root();await db.exec("update naturecare_private.custody_audit_cases set due_date=naturecare_private.today()-1");
   await as(writer);assert.equal((await q('select admin_custody_followup_list(null,null,true,true)')).rows.length,1);await as(full);assert.equal((await q('select admin_custody_followup_list(null,null,true,true)')).rows.length,0);
   await root();await db.query('update naturecare_private.custody_entries set amount=10 where order_id=$1',[order]);await capture(id(9941));await as(reader);const row=(await q('select admin_custody_followup_list()')).rows[0];assert.equal(row.not_in_observation,true);assert.equal(row.status,'open');
  });
  await scoped('event history pages and revoked assignees are explicit',async()=>{
   await as(full);await save(9950,'save');for(let n=0;n<22;n++)await save(9960+n,'note',n+1,{note:'ملاحظة '+n});
   const a=await read(),b=await read(report,key,20);assert.equal(a.events.length,20);assert.equal(a.has_more,true);assert.equal(b.events.length,3);assert.equal(b.has_more,false);
   await root();await db.query('delete from admins where auth_user_id=$1',[userId(writer)]);await as(full);assert.equal((await read()).case.assignee_available,false);await assert.rejects(save(9985,'review',23),/المسؤول السابق/);
  });
  await scoped('case list pagination retains every assigned discrepancy and respects status filters',async()=>{
   await root();
   for(let n=0;n<23;n++)await db.query("insert into orders(id,customer_name,customer_phone,captain_id,status,items_total,list_total,total,owed_amount,delivered_at,order_source)values($1,'صفحة','0933123450',$2,'delivered',10,10,10,10,now(),'captain_sale')",[id(10100+n),cap]);
   await db.exec("update naturecare_private.custody_entries set amount=8 where kind='collection'");await capture(id(10150));await as(full);
   for(let n=0;n<23;n++)await save(10200+n,'save',0,{report:id(10150),key:'order:'+id(10100+n)});
   const first=await q('select admin_custody_followup_list()'),last=await q('select admin_custody_followup_list(null,null,false,false,20)');
   assert.equal(first.total,23);assert.equal(first.rows.length,20);assert.equal(first.has_more,true);assert.equal(last.rows.length,3);assert.equal(last.has_more,false);
   await save(10300,'review',1,{report:id(10150),key:'order:'+id(10100)});assert.equal((await q("select admin_custody_followup_list(null,'reviewed')")).rows.length,1);
  });
  await scoped('an event write failure rolls the entire case change back',async()=>{
   await as(full);await save(9986,'save');await root();await db.exec("create function public.case_event_failure()returns trigger language plpgsql as $$begin raise exception 'event failed';end$$;create trigger case_event_failure before insert on naturecare_private.custody_audit_case_events for each row execute function public.case_event_failure()");
   await as(full);await assert.rejects(save(9987,'start',1),/event failed/);const current=await read();assert.equal(current.case.revision,1);assert.equal(current.case.status,'open');assert.equal(current.events.length,1);
  });
  await db.exec('rollback');
 }finally{await db.close();}
});
