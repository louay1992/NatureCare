/* The ads funding agencies on the real migration chain, for the console browser journeys: the subscription owner, an
   accountant with the ads finance permission, agency representatives who joined through their invite, and a member whose
   campaign ran on an agency's account. Every call goes through the same RPCs the console makes, as that person. */
const { createHash } = require('node:crypto');
const { company, id } = require('./goals-fixture.cjs');
const { claims, seedAccount, userId } = require('./database-fixture.cjs');

const hash = token => createHash('sha256').update(token).digest('hex');
const pricing = { enabled: true, fee_rate: '0.2', tax_rate: '0', fx_rate: '10000', provider_currency: 'USD',
  min_daily_budget: '1', quote_minutes: 30, simulation: true, objectives: ['messages', 'traffic', 'reach', 'engagement'] };
const daily = { budget_type: 'daily', provider_budget: '5', duration_days: 7 };

async function agencyBooks(prefix) {
  const c = await company(prefix);
  const { db, raw } = c;
  let next = 7100;
  const key = () => id(next++);
  const person = async email => { await db.exec('reset role'); await seedAccount(db, email); return { email, uid: userId(email) }; };
  const by = async (user, sql, args, options) => {
    await db.exec('reset role;set role authenticated');
    await db.query("select set_config('request.jwt.claims',$1,false)", [claims(user.email, user.uid, options)]);
    return Object.values((await db.query(sql, args)).rows[0])[0];
  };
  const service = async (sql, args) => {
    await db.exec('reset role;set role service_role');
    return Object.values((await db.query(sql, args)).rows[0])[0];
  };
  await raw('insert into public.subscription_owners(user_id) values($1)', [c.who('admin').uid]);
  const owner = c.who('admin');
  const accountant = await person(`${prefix}-accountant@test`);
  await raw("insert into public.admins(email, auth_user_id, perms) values($1,$2,'{ads_finance}')", [accountant.email, accountant.uid]);

  // A PostgREST-shaped call: named arguments, objects sent as JSON, the database's own error message returned as is.
  async function rpc(user, name, args = {}) {
    if (!/^[a-z_]+$/.test(name)) throw new Error('Unexpected RPC name');
    const keys = Object.keys(args).filter(k => /^p_[a-z_]+$/.test(k));
    const values = keys.map(k => args[k] !== null && typeof args[k] === 'object' ? JSON.stringify(args[k]) : args[k]);
    return by(user, `select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')})`, values);
  }
  // The Edge Function's partner_check for simulated preview accounts: the caller's own target, then the server check.
  async function edge(user, body) {
    if (body.action !== 'partner_check') throw new Error('Unexpected Edge Function action');
    const target = await rpc(user, 'ads_partner_check_target', { p_account: body.account });
    if (!target?.simulated) throw new Error('Only simulated accounts are checked in this fixture');
    return { checked: await service('select ads_partner_simulated_check($1)', [target.account_ref]) === true };
  }
  // The representative opens the owner's link, receives the verification email, proves the mailbox and sets a password.
  async function join(token, email) {
    const sent = await service('select ads_partner_invite_send($1)', [hash(token)]);
    const rep = await person(email);
    await service('select ads_partner_invite_sent($1,true,$2)', [sent.invite_id, rep.uid]);
    const mailbox = { method: 'invite', timestamp: Math.floor(Date.now() / 1000) + 1 };
    await by(rep, 'select ads_partner_setup_access()', [], mailbox);
    await raw("update auth.users set encrypted_password = 'set-by-' || id::text where id = $1", [rep.uid]);
    const done = await by(rep, 'select ads_partner_complete_setup()', [], mailbox);
    return { ...rep, partner_id: done.partner.id, partner_name: done.partner.name };
  }
  // A member's campaign quoted on the current execution account, sent and then stopped in Meta.
  async function memberCampaign() {
    await c.marketer('Mira', id(20), id(120), 'Mira', '0900000401', c.teams.A, 'sup');
    await raw('update public.commerce_settings set withdrawals_enabled = true where id');
    await c.call('admin', "select earnings_admin_adjust($1,$2,'reward',$3,'رصيد للاختبار')", [key(), c.who('Mira').uid, 2000000]);
    const member = (action, entity, data = {}) =>
      c.call('Mira', 'select ads_member_action($1,$2,$3::jsonb,$4)', [action, entity, JSON.stringify(data), key()]);
    const ready = await member('simulate_connect', null, { platform: 'facebook', scenario: 'ready' });
    const page = ready.pages.find(x => x.status === 'verified').id;
    const post = (await c.call('Mira', 'select ads_member_posts($1,0,3)', [page])).posts[0].meta_post_id;
    await member('save_draft', null, { page_id: page, title: 'ترويج عبوة الورد', creative_type: 'post', creative_url: '',
      post: { meta_post_id: post }, objective: 'reach', destination: '', region: 'سوريا', mode: 'quick', placements: [], ...daily });
    const draft = (await c.call('Mira', 'select ads_member_workspace()')).campaigns.find(x => x.status === 'draft');
    const quote = await c.call('Mira', 'select ads_member_price($1::jsonb)', [JSON.stringify(daily)]);
    const sent = (await member('submit', draft.id, { approved_total: quote.total, pricing_version: quote.pricing_version }))
      .campaigns.find(x => x.id === draft.id);
    await raw("update naturecare_private.ads_campaigns set status = 'stopped' where id = $1", [sent.id]);
    return sent;
  }
  const memberBooks = async () => JSON.stringify([
    await raw('select user_id, kind, amount, ref_id from naturecare_private.ledger_entries order by id'),
    await c.balance('Mira')]);
  await c.call('admin', 'select ads_admin_action($1,$2,$3::jsonb,$4)', ['update_settings', null, JSON.stringify(pricing), key()]);
  return { ...c, key, person, by, service, owner, accountant, rpc, edge, join, memberCampaign, memberBooks };
}

module.exports = { agencyBooks, hash };
