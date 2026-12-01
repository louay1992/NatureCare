const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const root=path.resolve(__dirname,'..'),dir=path.join(root,'supabase/migrations');
test('the merged personal/peer migration chain has unique versions and preserves the imported peer SQL byte for byte',()=>{
 const files=fs.readdirSync(dir).filter(x=>x.endsWith('.sql')).sort(),versions=files.map(x=>x.split('_')[0]);
 assert.equal(new Set(versions).size,versions.length,'Supabase migration history cannot contain two independent changes under one version');
 const aliases=require('../docs/verification/preview-migration-aliases-20261201.json').migrations;
 for(const row of aliases){
  assert.equal(createHash('sha256').update(fs.readFileSync(path.join(dir,row.canonical))).digest('hex'),row.sha256,'an applied peer migration body must not change during reconciliation');
  assert.equal(fs.existsSync(path.join(dir,row.previous)),false,'old and canonical aliases must not both execute');
 }
 assert.ok(files.indexOf('20261201005000_personal_orders_review_fixes.sql')<files.indexOf('20261201174500_peer_view_column_bridge.sql'));
 assert.ok(files.indexOf('20261201174500_peer_view_column_bridge.sql')<files.indexOf(aliases[0].canonical));
 assert.ok(files.indexOf(aliases.at(-1).canonical)<files.indexOf('20261201174505_combined_captain_balances.sql'));
});
