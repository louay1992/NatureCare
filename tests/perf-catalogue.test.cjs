const fs=require('node:fs'),vm=require("node:vm"),assert=require('node:assert/strict'),test=require('node:test');
const get=(p,a=1,b=1e7)=>fs.readFileSync(p,'utf8').split('\n').slice(a-1,b).join('\n');
const section=(a,b)=>{const s=get('console-app.js');return s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)))};
const noop=()=>{}, empty=async()=>[], nm=['render','loadPendingCaptainInvoices','loadOffers','loadAvailability','paintCatalogue','catalogueLater','repaintCaptainAccount','checkUsers','loadTeams','loadTeamOptions','loadAudit','loadUsers','loadOrders','loadOrderLeaders','loadPickups','loadPaymentStats','inventoryRoute',
 // The refresh ends by reading an open order whose details did not come; no order is open here (without it: arabicError is not defined).
 'rereadOrder'];
const fakes=Object.fromEntries(nm.map(k=>[k,noop]));
async function dashboard(tab) {
let counts={};const request=async (k,r=[])=>{counts[k]=(counts[k]||0)+1;await new Promise(r=>setTimeout(r,5));return r};
const {ConsoleBackend}=await import('../console-data.js');
const references=new ConsoleBackend({});
references.read=(name)=>request(name);
let state={user:'synthetic',route:'catalogue',catalogue:{tab,selected:[]},inquiries:{},data:{}};
let ctx=vm.createContext({...fakes,state,document:{querySelector:noop},generation:0,catalogueRead:0,programmeRead:0,catalogueWaiters:[],askCatalogue:()=>({answer:Promise.resolve([])}),captainWork:{loadSummary:noop},requestsWork:{loadSummary:noop},shippingWork:{load:noop},investWork:{load:noop},diagnosticWork:{load:noop},incentivesWork:{load:noop},incentiveSettingsWork:{load:noop},LEADERSHIP_ROUTE:'leadership',EVENING_ROUTE:'evening',REQUESTS_ROUTE:'requests',INCENTIVES_ROUTE:'incentives',INCENTIVE_SETTINGS_ROUTE:'settings',WAIT_ROUTE:'wait',PEER_ROUTES:[],OPS_ROUTES:[],backend:{programmeAvailable:()=>references.programmeAvailable(),load:async()=>({}),attention:empty,stockAttention:empty,waitSupplyDrafts:empty,catalogue:empty,read:(k)=>request(k),openInquiryCount:()=>request('count',1),availabilityInquiries:(v)=>request('inquiries/'+v,[{id:1}])}});
await vm.runInContext('function inquiriesController'+get('console-availability.js').split('export function inquiriesController')[1].replace('export function','function')+'\n'+section('function refreshDirectory','let coverageRead')+'\n'+section('async function checkProgramme','function paintCatalogue')+'\nconst inquiriesWork=inquiriesController({state,backend,render,homeChanged:render});refresh()',ctx);
await new Promise(r=>setTimeout(r,16)); assert.equal(state.error,'');assert.equal(state.data.inquiriesOpen,1);return counts
}
test('catalogue refresh reads the badge and list once and checks the programme once',async()=>{
 assert.deepEqual(await dashboard('products'),{count:1,marketer_programme_settings:1});
 assert.deepEqual(await dashboard('inquiries'),{'inquiries/open':1,marketer_programme_settings:1});
});
test('a team refresh includes team requests, directory and options exactly once', async()=>{
 const calls=[];
 const ctx=vm.createContext({...fakes, LEADERSHIP_ROUTE:'leadership',EVENING_ROUTE:'evening',REQUESTS_ROUTE:'requests',
  INCENTIVES_ROUTE:'incentives',INCENTIVE_SETTINGS_ROUTE:'settings', WAIT_ROUTE:'wait',PEER_ROUTES:[], OPS_ROUTES:[],
  shippingWork:{load:noop},investWork:{load:noop},diagnosticWork:{load:noop},requestsWork:{load:noop},
  incentivesWork:{load:noop},incentiveSettingsWork:{load:noop},
  loadTeams:async()=>calls.push('teams'),loadTeamOptions:async()=>calls.push('options'),
  teamRequests:{reload:async()=>calls.push('requests')}});
 await vm.runInContext(section('function refreshDirectory','let lastBoot=')+"\nrefreshDirectory('teams')",ctx);
 assert.deepEqual(calls.sort(), ['options','requests','teams']);
});
