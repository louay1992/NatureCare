const {test}=require('node:test');
const assert=require('node:assert/strict');

const defaults={high:[14,12,11,10,9,8],balanced:[12,10,9,8,7,6],smart:[10,8,7,6.5,6,5]};
function fields(){
 const input={min:'5',max:'15'};
 for(const [name,rates] of Object.entries(defaults))rates.forEach((value,i)=>{input['band-'+name+'-'+i]=String(value);});
 return input;
}

test('the administration edits all 18 rates as numbers and keeps the original arrays when limits change',async()=>{
 const {supervisorPresets,readSupervisorLimits}=await import('../console-supervisor-pricing.js');
 assert.deepEqual(supervisorPresets(null),defaults);
 const settings={supervisor_min:7,supervisor_max:12,supervisor_price_presets:structuredClone(defaults)};
 const effective={high:[12,12,11,10,9,8],balanced:[12,10,9,8,7,7],smart:[10,8,7,7,7,7]};
 assert.deepEqual(supervisorPresets(settings),defaults);
 assert.deepEqual(supervisorPresets(settings,{effective:true}),effective);
 assert.deepEqual(supervisorPresets({...settings,supervisor_price_presets:null}),effective);
 const edited=readSupervisorLimits({...fields(),min:'٧',max:'۱۲'});
 assert.equal(edited.canFit,true);
 assert.equal(edited.invalid.length,5);
 assert.deepEqual(edited.values.supervisor_price_presets,defaults);
 const fit=readSupervisorLimits({...fields(),min:'٧',max:'۱۲'},true);
 assert.equal(fit.message,'');
 assert.deepEqual(fit.values,{min:7,max:12,supervisor_price_presets:effective});
 assert.deepEqual(settings.supervisor_price_presets,defaults);
});

test('Arabic decimal percentages are accepted, and invalid, missing, inverted or overprecise entries block saving',async()=>{
 const {readSupervisorLimits}=await import('../console-supervisor-pricing.js');
 const read=(value,fit=false)=>readSupervisorLimits({...fields(),'band-smart-1':value},fit);
 assert.equal(read('٦٫٥').values.supervisor_price_presets.smart[1],6.5);
 assert.equal(read('۶,۵۰').values.supervisor_price_presets.smart[1],6.5);
 for(const value of [undefined,null,'','5.123','12%','3e1','<script>','-1','1,2.1','1001']){
  assert.deepEqual(read(value).invalid,['band-smart-1']);
  assert.deepEqual(read(value,true).invalid,['band-smart-1']);
 }
 assert.deepEqual(read('16').invalid,['band-smart-1']);
 assert.equal(read('16',true).values.supervisor_price_presets.smart[1],15);
 assert.deepEqual(readSupervisorLimits({...fields(),min:16,max:15}).invalid,['min','max']);
 assert.equal(readSupervisorLimits({...fields(),min:'0',max:'0'},true).values.supervisor_price_presets.high[0],0);
});

test('the rise above which a supervisor is warned travels with the limits, from 0 to 100 with two decimals',async()=>{
 const {readSupervisorLimits}=await import('../console-supervisor-pricing.js');
 assert.equal(readSupervisorLimits({...fields(),rise_warn:'١٢٫٥'}).values.customer_rise_warn,12.5);
 assert.equal(readSupervisorLimits({...fields(),rise_warn:'0'}).values.customer_rise_warn,0);
 for(const value of ['','101','-1','5.123','10%'])assert.deepEqual(readSupervisorLimits({...fields(),rise_warn:value}).invalid,['rise_warn']);
 assert.match(readSupervisorLimits({...fields(),rise_warn:'101'}).message,/نسبة التنبيه/);
 // A console without the field sends the limits as before.
 assert.equal('customer_rise_warn' in readSupervisorLimits(fields()).values,false);
});

test('the admin preview rounds once to whole SYP, ties up, and never shows a loss or an overflowing quote',async()=>{
 const {wholeTeamPrice,teamPriceSpan}=await import('../console-supervisor-pricing.js');
 assert.equal(wholeTeamPrice(1750,6.5),1864);
 assert.equal(wholeTeamPrice(105,10),116);
 assert.equal(wholeTeamPrice(105,3.33),108,'108.4965 must not first round to 108.50');
 assert.equal(wholeTeamPrice(205.75,5),216);
 assert.equal(wholeTeamPrice(2.25,0),null);
 assert.equal(wholeTeamPrice(0.01,15),null);
 assert.equal(wholeTeamPrice(9999999999.99,10),null);
 assert.equal(teamPriceSpan(1750,6.5,6.5),'1,864 ل.س');
 assert.match(teamPriceSpan(0.01,5,15),/موقوف/);
 assert.match(teamPriceSpan(9999999999.99,5,15),/يتجاوز/);
});

test('catalogue studio regular, discount and crossed prices match the rounded team price',async()=>{
 const {phonePreview}=await import('../console-catalogue.js');
 const form={elements:{price:{value:'1750'}},dataset:{},querySelectorAll:()=>[]};
 const data={settings:{supervisor_min:6.5,supervisor_max:6.5}};
 assert.match(phonePreview(form,data,'detail'),/<strong>1,864 ل\.س<\/strong>/);
 form.dataset={offerType:'percent',offerValue:10};
 const promo=phonePreview(form,data,'detail');
 assert.match(promo,/<strong>1,677 ل\.س<\/strong>/);
 assert.match(promo,/<s class="phone-was">1,864 ل\.س<\/s>/);
 form.dataset={};form.elements.price.value='0.01';
 assert.match(phonePreview(form,data,'detail'),/<strong>موقوف/);
});

test('customer guidance allows warning exceptions but cannot override profit bands', async()=>{
 const {guidanceProblem,guidanceSheet}=await import('../console-supervisor-pricing.js');
 const bands=[[500,50,100],[null,12,20]];
 assert.equal(guidanceProblem(bands),null);
 assert.equal(guidanceProblem([[500,12,12],[null,10,20]])[0],'hard0');
 assert.equal(guidanceProblem([[500,12,20],[499,10,15],[null,9,10]])[0],'until1');
 assert.equal(guidanceProblem([[null,NaN,200]])[0],'soft0');
 assert.equal(guidanceProblem([[null,100,200]]),null);
 const rule={enabled:true,bands};
 assert.match(guidanceSheet(rule,true),/value="skip"/);
 assert.match(guidanceSheet(rule,true),/value="categories"/);
 assert.doesNotMatch(guidanceSheet({...rule,open:['legacy']},true),/name="confirmOpen"|value="open"/);
 assert.doesNotMatch(guidanceSheet(rule,false),/type="submit"/);
});
