const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');

const admin='devices-admin@test', first='devices-first@test', second='devices-second@test';
const as=(db,email)=>db.query("select set_config('request.jwt.claims',$1,false)",[claims(email)]);
const report=(db,device,version,code,extra={})=>db.query('select captain_report_app($1,$2,$3,$4,$5,$6,$7)',
  [id(device),version,code,extra.channel||'production',extra.platform||'android',extra.os??'14',extra.model??'Pixel 8']);

test('captains report their app build per device and management sees every captain, including those never reported',async()=>{
  const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
  try{
    await bootstrap(db);
    for(const email of [admin,first,second])await seedAccount(db,email);
    await db.exec(`insert into admins(email,auth_user_id) values('${admin}','${userId(admin)}');
      insert into captains(id,name,email,auth_user_id) values('${id(1)}','أحمد','${first}','${userId(first)}'),('${id(2)}','بلال','${second}','${userId(second)}'),
        ('${id(3)}','جود','devices-third@test',null);`);
    await db.exec('set role authenticated');

    await as(db,first);
    await report(db,100,'3.6.0',36000);
    await report(db,101,'3.6.91',36091,{channel:'preview',model:'Galaxy\u0007 A15',os:' 13 '});
    await assert.rejects(report(db,102,'3.6.0; drop',36000),/check constraint/);
    await assert.rejects(report(db,102,'3.6.0',0),/check constraint/);
    await assert.rejects(report(db,102,'3.6.0',36000,{channel:'beta'}),/check constraint/);
    await assert.rejects(db.query('select * from naturecare_private.captain_app_devices'),/permission denied/);
    await assert.rejects(db.query('select admin_captain_app_versions()'),/الإدارة الكامل/);

    await as(db,second);
    await report(db,100,'3.7.0',37000);

    await as(db,admin);
    await assert.rejects(report(db,103,'3.7.0',37000),/غير مسموح/);
    const rows=(await db.query('select admin_captain_app_versions() v')).rows[0].v;
    assert.deepEqual(rows.map(r=>[r.name,r.devices.length]),[['أحمد',1],['بلال',1],['جود',0]],'a handed-over phone moves to its new captain');
    const preview=rows[0].devices[0];
    assert.deepEqual([preview.app_version,preview.version_code,preview.channel,preview.model,preview.os_version],['3.6.91',36091,'preview','Galaxy A15','13']);
    assert.equal(rows[1].devices[0].app_version,'3.7.0');
    const one=(await db.query('select admin_captain_app_versions($1) v',[id(2)])).rows[0].v;
    assert.deepEqual(one.map(r=>r.name),['بلال']);

    await db.exec('reset role');
    const seen=async()=>{
      const role=(await db.query('select current_user v')).rows[0].v;
      await db.exec('reset role');
      try{return (await db.query(`select last_seen_at from naturecare_private.captain_app_devices where device_id=$1`,[id(100)])).rows[0].last_seen_at.getTime();}
      finally{if(role!=='postgres')await db.exec(`set role ${role}`);}
    };
    await db.exec(`update naturecare_private.captain_app_devices set last_seen_at=now()-interval '5 minutes' where device_id='${id(100)}'`);
    const before=await seen();
    await db.exec('set role authenticated');await as(db,second);
    await report(db,100,'3.7.0',37000);
    assert.equal(await seen(),before,'an unchanged report within ten minutes is not written');
    await report(db,100,'3.7.1',37010);
    assert.ok(await seen()>before,'a new build is written at once');
  }finally{await db.close();}
});
