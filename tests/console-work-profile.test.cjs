const {test} = require('node:test');
const assert = require('node:assert/strict');

const person = {role:'marketer',id:'membership-a',user_id:'account-a',name:'مسوّقة',status:'approved',
 team:{id:'team-a',code:'000001',name:'<b>الفريق</b>'},orders:{open:1,total:1}};

test('a profile preserves membership, account, and captain identities separately', async () => {
 const {profileOrderFilter,profileFinancialIdentity}=await import('../console-daily-profile.js');
 assert.deepEqual(profileOrderFilter(person),{member:'membership-a'});
 assert.deepEqual(profileFinancialIdentity(person),['user','account-a']);
 assert.deepEqual(profileFinancialIdentity({...person,user_id:null}),['membership','membership-a']);
 assert.equal(profileOrderFilter({...person,status:'no_team'}),null);
 assert.equal(profileOrderFilter({...person,role:'other'}),null);
 assert.deepEqual(profileFinancialIdentity({...person,role:'captain',id:'captain-id'}),['captain','captain-id']);
 for(const role of ['supervisor','manager','deputy','captain']){
  assert.deepEqual(profileOrderFilter({role,id:'d'}),{[role]:'d'});
 }
});

test('profile tabs follow each separate read permission and keep restricted actions out',async()=>{
 const {userSheet}=await import('../console-users.js');
 const readOnly={canRead:r=>r==='staff',canReadFinancial:true,canEdit:()=>false};
 const marked=userSheet(person,readOnly);
 assert.match(marked,/data-profile-tab="membership"/);
 assert.doesNotMatch(marked,/data-profile-tab="(orders|finance|activity|earnings)"|earn-adjust:|fs-open-user|earn-statement/);
 assert.doesNotMatch(marked,/<b>الفريق/);
 for(const [route,tab] of [['financial-statements','finance'],['rewards','earnings'],['activity','activity'],['orders','orders']]){
  const body=userSheet(person,{...readOnly,canRead:r=>['staff',route].includes(r)});
  assert.match(body,new RegExp('data-profile-tab="'+tab+'"'));
  assert.equal((body.match(/data-profile-tab=/g)||[]).length,3);
  assert.doesNotMatch(body,/earn-adjust:/);
 }
 const captain = userSheet({role:'captain',id:'c',user_id:'u',account:{due:10},areas:[],payments:[]},readOnly);
 assert.doesNotMatch(captain,/payment:c|earnings/);
 const independent=userSheet({...person,status:'no_team',team:null},{canRead:()=>true});
 assert.doesNotMatch(independent,/data-profile-tab="orders"/);
});
