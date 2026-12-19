// Synthetic data for scripts/perf/console-harness.cjs (PR 10 of the performance plan), so its numbers can be measured
// again without a database:
//
//   node scripts/perf/console-synthetic-data.cjs <data dir> [products=5200]
//
// It writes the three read RPCs the catalogue and the Excel import read (admin_catalogue.json, admin_products.json,
// commerce_admin_data.json) in the shapes the console reads. Every value is made up: no name, phone or price comes from a
// real record. The harness answers every other read with an empty list.
const fs=require('node:fs'),path=require('node:path');
const [dir,count='5200']=process.argv.slice(2);
const total=Number(count);
if(!dir||!Number.isSafeInteger(total)||total<1){console.error('usage: console-synthetic-data.cjs <data dir> [products]');process.exit(2);}
fs.mkdirSync(dir,{recursive:true});
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const categories=[[uuid(900),'العناية بالبشرة'],[uuid(901),'العناية بالشعر'],[uuid(902),'زيوت']];
const products=[];
for(let i=1;i<=total;i++){
 const [category_id,category]=categories[i%categories.length];
 const p={id:uuid(i),name:'منتج '+i+' '+['ورد','زيت','صابون','كريم'][i%4],category_id,category,price:100,price_usd:1,cost:40,cost_usd:0.4,
  manual_prices:false,max_order_qty:5,marketer_profit_cap:20,marketer_points:0,supervisor_points:0,sales_unit:'قطعة',active:true,app_published:true,
  archived_at:null,summary:'ملخص',description:'',usage:'',ingredients:'',warnings:'',tags:['ترطيب','عناية'],updated_at:'2026-11-29T08:00:00Z',
  created_at:'2026-11-01T08:00:00Z',
  media:[{id:'m'+i,kind:'image',url:'https://cdn.example.test/'+i+'.webp',thumb_url:'https://cdn.example.test/'+i+'-t.webp',alt:'',role:'card',
   position:0,frames:[],width:800,height:800,bytes:8000,mime:'image/webp',shared:0}],
  collections:[],complements:[],alternatives:[],issues:i%7?[]:['cover'],status:i%7?'published':'published_issues',stock:{on_hand:12,reserved:2},
  sold_30d:7,option_value:null,family_id:null,barcode:'6291'+i,popular_rank:i<50?i:null,fresh:i>total-50};
 // One product in ten opens a family of two options (the family rows of the table).
 if(i%10===1&&i<total){p.option_value='أحمر';p.option_position=0;p.family_name='عائلة '+i;}
 else if(i%10===2){p.option_value='أزرق';p.option_position=1;p.family_id=uuid(i-1);}
 products.push(p);
}
const write=(name,value)=>fs.writeFileSync(path.join(dir,name+'.json'),JSON.stringify(value));
write('admin_catalogue',{products,collections:[],tags:['ترطيب','عناية'],rankings:{new_days:30,new_count:20,popular_days:30,popular_count:50}});
write('admin_products',products.map(({media,collections,complements,alternatives,issues,status,stock,sold_30d,...row})=>row));
const provinces=[{id:uuid(1001),name:'دمشق',active:true}];
const areas=[{id:uuid(2001),province_id:uuid(1001),name:'المزة',captain_id:null,delivery_fee:5,active:true}];
write('commerce_admin_data',{schema:1,provinces,areas,categories:categories.map(([id,name],position)=>({id,name,active:true,position})),media:[],
 settings:{id:true,supervisor_min:0,supervisor_max:50},audit:[],teams:[],memberships:[]});
console.log('wrote',total,'synthetic products to',path.resolve(dir));
