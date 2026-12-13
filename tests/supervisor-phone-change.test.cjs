const test = require('node:test');
const assert = require('node:assert/strict');
const { claims } = require('./database-fixture.cjs');
const { company, id } = require('./goals-fixture.cjs');

test('only the verified service can reserve an active supervisor login and Auth rechecks the reservation atomically', async t => {
  const c = await company('sph');
  t.after(() => c.db.close());
  await c.marketer('m', id(603), id(604), 'مها', '0933000101', c.teams.A, 'sup');
  const uid = role => c.who(role).uid;
  const rpc = 'select public.marketer_prepare_phone_change($1,$2)';
  const service = async (query, params) => {
    await c.db.exec('reset role; set role service_role');
    return c.one(query, params);
  };
  const prepare = (role, phone) => service(rpc, [uid(role), phone]);
  const change = (role, phone) => c.raw('update auth.users set email=$2 where id=$1', [uid(role), phone + '@sales.naturecare.local']);
  const profile = role => c.raw(`select a.user_id,a.phone,u.email,u.encrypted_password,u.raw_app_meta_data
    from naturecare_private.staff_accounts a join auth.users u on u.id=a.user_id where a.user_id=$1`, [uid(role)]);
  const old = '0911000081', next = '0933000102';
  await assert.rejects(prepare('sup', next), /هوية الدخول/);
  await c.raw("update auth.users u set email=a.phone||'@sales.naturecare.local' from naturecare_private.staff_accounts a where u.id=a.user_id");
  const [before] = await profile('sup');
  // The endpoint's original-session gate is deliberately independent of the
  // sign-in method. A linked Google identity cannot stand in for verification.
  const login = id(620);
  const businessUser = async (email, session) => {
    await c.as('sup');
    await c.db.query("select set_config('request.jwt.claims',$1,false)", [claims(email, uid('sup'), {session, method: 'oauth'})]);
    return c.one('select current_business_auth_id()');
  };
  await c.raw("insert into auth.identities(provider_id,user_id,provider) values('linked-supervisor',$1,'google')", [uid('sup')]);
  await c.raw('insert into auth.sessions(id,user_id) values($1,$2)', [login, uid('sup')]);
  assert.equal(await businessUser(before.email, login), null);
  const remembered = await service('select marketer_otp_remember($1,$2)', [uid('sup'), uid('sup')]);
  assert.equal(remembered.ok, true);
  const trust = session => service('select marketer_otp_trust($1,$2,$3)', [remembered.token, uid('sup'), session]);
  assert.deepEqual(await trust(login), {ok: true});
  assert.equal(await businessUser(before.email, login), uid('sup'));
  await assert.rejects(c.call('sup', rpc, [uid('sup'), next]), /permission denied/);
  await c.db.exec('reset role; set role anon');
  await assert.rejects(c.one(rpc, [uid('sup'), next]), /permission denied/);
  for (const role of ['manager', 'deputy', 'admin', 'cap1']) await assert.rejects(prepare(role, next), /غير مسموح/);
  await assert.rejects(change('sup', next), /طلب صالح/);
  for (const phone of ['0911111111', 'invalid', null]) await assert.rejects(prepare('sup', phone), /صالح/);
  for (const phone of ['0933000101', '0944000001']) await assert.rejects(prepare('sup', phone), /مستخدم/);
  await c.raw("update auth.users set phone='+963933000109' where id=$1", [uid('deputy')]);
  await assert.rejects(prepare('sup', '0933000109'), /مستخدم/);

  await c.raw(`insert into naturecare_private.access_recoveries(id,user_id,actor,reason,outcome,issued_hash)
    select $1,id,$3,'temporary password','issued',encrypted_password from auth.users where id=$2`, [id(611), uid('sup'), uid('admin')]);
  await assert.rejects(prepare('sup', next), /المؤقتة/);
  await c.raw('update naturecare_private.access_recoveries set changed_at=now() where id=$1', [id(611)]);
  await prepare('sup', next);
  await prepare('sup', next); // an exact retry after a lost response
  await assert.rejects(prepare('sup', '0933000103'), /تغيير آخر/);
  await assert.rejects(prepare('supB', next), /unique|مستخدم|تغيير آخر/);
  await assert.rejects(change('sup', '0933000103'), /طلب صالح/);
  await c.raw("update naturecare_private.marketer_phone_changes set expires_at=now()-interval '1 minute' where user_id=$1", [uid('sup')]);
  await assert.rejects(change('sup', next), /طلب صالح/);
  await prepare('sup', next);

  await c.raw('update sales_teams set active=false where id=$1', [c.teams.A]);
  await assert.rejects(change('sup', next), /مشرفة فعّال/);
  await assert.rejects(prepare('sup', next), /مشرفة فعّال/);
  await c.raw('update sales_teams set active=true where id=$1', [c.teams.A]);
  await c.raw(`insert into naturecare_private.self_registrations(id,phone,name,province_id,team_id)
    values($1,$2,'حساب قيد الإنشاء',$3,$4)`, [id(612), next, c.province, c.teams.A]);
  await assert.rejects(change('sup', next), /قيد التسجيل/);
  await c.raw('delete from naturecare_private.self_registrations where id=$1', [id(612)]);
  assert.deepEqual(await profile('sup'), [before]);

  await c.raw(`insert into naturecare_private.otp_challenges(purpose,phone,user_id,code_hash,channel,client_key,expires_at)
    values('reset',$1,$2,'test','sms','supervisor-otp-test',now()+interval '10 minutes')`, [old, uid('sup')]);
  await c.raw(`insert into naturecare_private.otp_trusted_devices(user_id,token_hash,expires_at)
    values($1,'other',now()+interval '1 hour')`, [uid('supB')]);
  await change('sup', next);
  assert.deepEqual(await profile('sup'), [{...before, phone: next, email: next + '@sales.naturecare.local'}]);
  assert.deepEqual(await c.raw('select user_id from naturecare_private.marketer_phone_changes'), []);
  assert.deepEqual(await c.raw('select user_id from naturecare_private.otp_trusted_devices'), [{user_id: uid('supB')}]);
  assert.deepEqual(await c.raw("select user_id from auth.identities where provider_id='linked-supervisor'"), [{user_id: uid('sup')}]);
  assert.equal(await businessUser(next + '@sales.naturecare.local', login), uid('sup'));
  await c.raw('insert into auth.sessions(id,user_id) values($1,$2)', [id(621), uid('sup')]);
  assert.equal((await trust(id(621))).code, 'invalid');
  assert.deepEqual(await c.raw('select expires_at<=now() and ticket_expires_at<=now() expired from naturecare_private.otp_challenges where user_id=$1', [uid('sup')]), [{expired: true}]);
  assert.deepEqual(await c.raw('select auth_user_id,phone from marketer_memberships'), [{auth_user_id: uid('m'), phone: '0933000101'}]);
  await assert.rejects(change('sup', old), /طلب صالح/);
  // The old 091 login was valid for this account, but after leaving it the
  // same digits are a new assignment and must pass today's prefix check.
  await assert.rejects(prepare('sup', old), /رقم موبايل سورياً صالحاً/);
  assert.equal((await profile('sup'))[0].phone, next);
  await assert.rejects(prepare('supB', next), /مستخدم/);
  await prepare('sup', next);
  assert.deepEqual(await c.raw('select user_id from naturecare_private.marketer_phone_changes'), []);

  // The staff-contact migration may be present in the chain. Neither route may
  // consume the other's ticket or attribute self-service to an administrator.
  if ((await c.raw("select to_regprocedure('public.admin_prepare_staff_phone(uuid,text,text)') is not null present"))[0].present) {
    const admin = (role, oldPhone, newPhone) => c.call('admin', 'select admin_prepare_staff_phone($1,$2,$3)', [uid(role), oldPhone, newPhone]);
    await prepare('sup', '0933000103');
    await assert.rejects(admin('sup', next, '0933000103'), /تغيير آخر/);
    await change('sup', '0933000103');
    await admin('sup', '0933000103', '0933000104');
    await assert.rejects(prepare('sup', '0933000104'), /تغيير آخر/);
    await change('sup', '0933000104');
    assert.equal((await profile('sup'))[0].phone, '0933000104');
    assert.deepEqual(await c.raw(`select actor_id,after_data->>'phone' phone from commerce_audit_log
      where entity_id=$1 and entity_kind='user_supervisor' and action='UPDATE' and after_data ? 'phone'`, [uid('sup')]),
      [{actor_id: uid('admin'), phone: '0933000104'}]);
  }

  await prepare('m', '0944000123');
  await change('m', '0944000123');
  assert.deepEqual(await c.raw(`select m.phone,k.phone as sales from marketer_memberships m
    join marketers k on k.id=m.marketer_id where m.id=$1`, [c.members.m]), [{phone: '0944000123', sales: '0944000123'}]);

  await t.test('a provisioned supervisor can restore an allocated number but cannot reclaim a legacy prefix', async () => {
    const user = id(631), manager = id(633), original = '0931000002', replacement = '0933000997';
    const activate = async (account, request, role, phone, leader = null) => {
      const args = [request, role, role + ' قبول', phone, leader && c.province, [], leader && 10,
        leader && 'فريق القبول', leader && 'ACCEPT26', leader];
      let referral = '';
      if (leader && (await c.raw("select to_regprocedure('public.staff_referral_preview(text)') is not null present"))[0].present) {
        const {code} = await c.call('admin', 'select admin_leader_assignment_save($1,$2::jsonb)',
          [id(635), {manager_auth_id: leader, holder: 'manager'}]);
        const preview = await c.call('admin', 'select staff_referral_preview($1)', [code]);
        assert.equal(preview.manager_auth_id, leader);
        args.push(code, preview.revision);
        referral = ',p_referral_code=>$11,p_referral_revision=>$12';
      }
      const staff = await c.call('admin',
        'select staff_prepare($1,$2,$3,$4,$5,null,null,$6,$7,$8,$9,null,$10,null' + referral + ')', args);
      await c.raw('insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values ($1,$2,now(),$3)',
        [account, staff.email, { provider: 'email', providers: ['email'] }]);
      await c.raw('update auth.users set raw_app_meta_data=raw_app_meta_data||$2::jsonb where id=$1',
        [account, { nc_staff_request: request, sales_role: role }]);
      assert.deepEqual(await c.raw('select id from naturecare_private.staff_requests where id=$1', [request]), []);
    };
    await activate(manager, id(634), 'manager', '0911000001');
    await activate(user, id(632), 'supervisor', original, manager);
    const identity = () => c.raw(`select a.phone, u.email, t.id team, t.supervisor_auth_id
      from naturecare_private.staff_accounts a join auth.users u on u.id=a.user_id
      join sales_teams t on t.supervisor_auth_id=a.user_id where a.user_id=$1`, [user]);
    const initial = await identity();
    assert.equal(initial.length, 1);
    const assign = async phone => {
      await service(rpc, [user, phone]);
      await c.raw('update auth.users set email=$2 where id=$1', [user, phone + '@sales.naturecare.local']);
    };
    await assign(replacement);
    await assert.rejects(service(rpc, [user, '0911000002']), /رقم موبايل سورياً صالحاً/);
    assert.deepEqual(await identity(), [{ ...initial[0], phone: replacement, email: replacement + '@sales.naturecare.local' }]);
    assert.deepEqual(await c.raw('select user_id from naturecare_private.marketer_phone_changes where user_id=$1', [user]), []);
    await assign(original);
    assert.deepEqual(await identity(), initial);
    assert.deepEqual(await c.raw('select id from marketer_memberships where auth_user_id=$1', [user]), []);
  });
});
