// Characterization test of behaviour that predates the customer chat: the team, seller and console branches of
// public.live_topic_allowed() as 20261224040000 left them. 20261226200000 replaces the dispatcher to add its chat branch;
// with that branch taken out, its body is the 20261224040000 body byte for byte, so every other family answers exactly
// as before.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const dispatcher=file=>{
 const sql=fs.readFileSync(path.join(root,'supabase/migrations',file),'utf8');
 const start=sql.indexOf('create or replace function public.live_topic_allowed() returns boolean');
 assert.ok(start>=0,file);
 return sql.slice(start,sql.indexOf('end $$;',start)+'end $$;'.length);
};

test('customer chat | the dispatcher keeps every other family as 20261224040000 left it',()=>{
 const before=dispatcher('20261224040000_console_live_signals.sql');
 const now=dispatcher('20261226200000_customer_chat.sql');
 const branch=/    when 'chat' then\n(?:      .*\n){2}/;
 assert.match(now,branch);
 assert.equal(now.replace(branch,''),before);
});
