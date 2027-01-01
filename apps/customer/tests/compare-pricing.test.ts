import assert from "node:assert/strict";
import test from "node:test";
import { cartReview, reviewAgain } from "../src/glass/CartAdjustment.ts";
import { cartReducer, emptyCart, lineFor, lineKey, MAX_LINES, type CartLine } from "../src/cart.ts";
import { alternatives, bill, budgetAmount, choices, packageSize, propose, rates, recheck, resolve, withinBudget,
  type Context } from "../src/glass/ComparePricing.ts";
import type { StoreProduct } from "../src/model.ts";
import { store } from "./fixture.ts";

const p = (id:string,name:string,price:number,patch:Partial<StoreProduct> = {}): StoreProduct => ({
  id,name,category_id:"face",media:[],tags:["الوجه"],options:[],available:true,price,order_limit:5,...patch,
});
const cream=p("cream","كريم أنوا",1500);
const stick=p("stick","ستيك واقي الشمس",1680,{category_id:"sun"});
const mineral=p("mineral","واقي الشمس المعدني",1050,{category_id:"sun"});
const colour=p("dye","شامبو ديكسي",1470,{category_id:"hair",options:[
  {id:"brown",value:"بني",price:1470,available:true,media:[],order_limit:2},
  {id:"black",value:"أسود",price:1470,available:true,media:[],order_limit:1},
]});
function scenario(items:[StoreProduct,number,string?][] = [], others:StoreProduct[] = []):Context {
  const shop = store({stockArea:"m",products:[cream,stick,mineral,colour,...others],
    offers:[{id:"one",kind:"bundle",product_id:"cream",buy_qty:2,gift_qty:1}]});
  const cart = emptyCart(shop.store.code);
  cart.lines = items.map(([product,q,o])=>lineFor(shop,product,o??null,q)!);
  return {cart,store:shop,door:0,shipping:false,fee:25000,area:"m"};
}
const chosen = (c:Context,id:string,option:string|null=null) => resolve(c.store,{product_id:id,option_id:option})!;

test("same product retains two independent choices, never the same exact SKU twice", () => {
  const c=scenario([[colour,1,"brown"]]);
  const a=chosen(c,"dye","brown"), b=chosen(c,"dye","black");
  assert.notEqual(a.key,b.key);
  const rows=choices(c.store,c.cart,"",a);
  assert.equal(rows[0].key,b.key);
  assert(!rows.some(r=>r.key===a.key));
  assert.deepEqual(choices(c.store,c.cart,"شامبو بني بدون أسود").map(r=>r.key),[a.key]);
  assert.equal(propose(c,a,2),null);
  assert.equal(propose(c,b,2),null);
  assert.equal(propose(c,b,1)?.next.lines.length,2);
  assert.deepEqual(propose(c,b,1,c.cart.lines[0])?.next.lines.map(lineKey),[b.key]);
  assert.equal(propose(c,a,1,c.cart.lines[0]),null);
  assert.equal(resolve(c.store,{product_id:"dye",option_id:"missing"}),null);
});

test("explicit replace and keep both, exact undo and a guarded second tap", () => {
  const c=scenario([[mineral,1]]);
  const to=chosen(c,"stick");
  const swap=propose(c,to,1,c.cart.lines[0])!, both=propose(c,to,1)!;
  assert.equal(swap.quote.total,26680);
  assert.equal(both.quote.total,27730);
  assert.equal(bill(c).total,26050);
  for(const plan of [swap,both]){
    const updated=cartReducer(c.cart,{type:"replace",expected:plan.before,cart:plan.next});
    const stale=cartReducer(updated,{type:"replace",expected:plan.before,cart:plan.next});
    assert.equal(stale,updated);
    assert.equal(cartReducer(updated,{type:"replace",expected:plan.next,cart:plan.before}),c.cart);
    assert.equal(recheck({...c,cart:updated},plan),null);
    assert.equal(recheck({...c,fee:200},plan),null);
    assert.equal(recheck({...c,area:"other"},plan),null);
    assert(recheck(c,plan));
  }
});

test("the ceiling includes delivery, honours locks, names the retained gift and cannot silently change the quantity",()=>{
  const c=scenario([[cream,2],[stick,1]]);
  assert.equal(bill(c).total,29680);
  const locked=[lineKey(c.cart.lines[0])];
  const [offer]=withinBudget(c,budgetAmount("٢٩٬١٠٠"),locked);
  assert.equal(offer.plan.quote.total,29050);
  assert.equal(offer.plan.gain,630);
  assert(offer.plan.sameGifts);
  assert.equal(offer.plan.quote.gifts[0].qty,1);
  assert.deepEqual(offer.plan.next.lines.map(l=>l.product_id),["cream","mineral"]);
  assert.equal(offer.plan.next.lines[0],c.cart.lines[0]);
  assert.equal(withinBudget(c,29049,locked).length,0);
  assert.equal(withinBudget(c,29100,[...locked,"stick:"]).length,0);
  assert.equal(withinBudget({...c,door:500},29100,locked).length,0);
  assert.equal(withinBudget({...c,fee:null},29100,locked).length,0);
  assert.equal(withinBudget({...c,area:"elsewhere"},29100,locked).length,0);
  assert.equal(budgetAmount("۲۹,۱۰۰"),29100);
  for(const text of ["-100", "12 34", "2e8","2.00","1،5","٠",""]) assert.equal(budgetAmount(text),0);
});

test("changing a gift, a delivery waiver or a threshold invalidates an approved substitution",()=>{
  const other=p("cheap","كريم اقتصادي",300);
  const c=scenario([[cream,2],[stick,1]],[other]);
  const [offer]=withinBudget(c,27800,[]);
  assert(!offer.plan.sameGifts);
  assert.equal(offer.plan.quote.gifts.length,0);
  const thresholds=[{title:"شحن",min:1000,kind:"none" as const,value:0,free_delivery:true}];
  assert.equal(recheck({...c,store:{...c.store,thresholds}},offer.plan),null);
  const edited={...c,store:{...c.store,products:c.store.products.map(it=>it.id==="cheap"?{...it,order_limit:1}:it)}};
  assert.equal(recheck(edited,offer.plan),null);
  assert.equal(withinBudget({...c,store:{...c.store,thresholds}},27800,[]).length,0);
});

test("use only an explicit comparable package amount, reject mixed units, sets and contradictory sizes",()=>{
  const c=scenario([],[
    p("a","أمبول ١٠٠ مل",1680),p("b","سيروم 50ml",3848),p("c","كريم ١٠ غرام",1680),p("d","عبوتين ١٠٠ مل",1850),
    p("e","كريم 100 مل",230,{summary:"العبوة ٥٠ مل"}),p("f","سيروم 50 ml",500,{category_id:"other"}),
    p("g","كريم ٢٠ غ",500),
  ]);
  const a=chosen(c,"a");
  assert.deepEqual(rates([a,chosen(c,"b")]),["١٦٫٨ ل.س / مل","٧٦٫٩٦ ل.س / مل"]);
  assert.equal(rates([a,chosen(c,"c")]),null);
  assert.equal(rates([a,chosen(c,"f")]),null);
  assert.equal(packageSize(chosen(c,"d")),null);
  assert.equal(packageSize(chosen(c,"e")),null);
  assert.equal(packageSize(chosen(c,"g"))?.unit,"غ");
});

test("pending, missing, invalid, unserviceable, cross-store and full carts cannot accept misleading substitutions",()=>{
  const c=scenario(), target=chosen(c,"stick");
  assert.equal(propose({...c,area:null},target,1),null);
  assert.equal(propose({...c,fee:-1},target,1),null);
  assert.equal(propose({...c,cart:{...c.cart,code:"other"}},target,1),null);
  assert.equal(propose(c,target,0),null);
  assert.equal(propose(c,target,1.5),null);
  assert.equal(propose(c,target,6),null);
  const full={...c.cart,lines:Array<CartLine>(MAX_LINES).fill(lineFor(c.store,cream,null)!)};
  assert.equal(propose({...c,cart:full},target,1),null);
  assert.equal(alternatives(c,chosen(c,"dye","black")).length,0);
  const demo=store({store:{...c.store.store,code:"PREVIEW"},products:c.store.products});
  const source={...c,cart:emptyCart("PREVIEW"),store:demo,area:null,fee:null};
  assert.equal(propose(source,chosen(source,"stick"),1)?.quote.total,1680);
});

test("a sold-out line can be replaced in place only after a complete valid requote", () => {
  const c=scenario([[cream,1],[stick,2]]);
  c.store={ ...c.store, products:c.store.products.map(p => p.id === stick.id ? {...p,available:false,order_limit:0} : p) };
  const source=chosen(c,stick.id), old=c.cart.lines[1];
  assert.equal(bill(c).valid,false);
  const options=alternatives(c,source,old);
  assert.equal(options.length,1);
  const {plan}=options[0];
  assert.equal(plan.from,old);
  assert.equal(plan.target.product_id,mineral.id);
  assert.equal(plan.quantity,2);
  assert.equal(plan.next.lines[0],c.cart.lines[0]);
  assert.equal(plan.next.lines[1].qty,2);
  assert.equal(plan.quote.valid,true);
  assert.equal(c.cart.lines[1],old);
  assert.ok(recheck(c,plan));
});

test("forgotten extras quote independently by shade and merge only the identical SKU", () => {
  const c=scenario([[cream,1],[colour,1,"brown"]]);
  const brown={product_id:"dye",option_id:"brown",qty:1},black={...brown,option_id:"black"};
  const extra={product_id:"cream",option_id:null,qty:2};
  const additions=[extra,brown,black];
  const plan=cartReview(c,additions);
  assert.ok(plan);
  assert.deepEqual(plan.next.lines.map(l => [l.product_id,l.option_id,l.qty,l.price]),[
    ["cream",null,3,1500],["dye","brown",2,1470],["dye","black",1,1470],
  ]);
  assert.equal(plan.after.total,25000+3*1500+3*1470);
  assert.equal(plan.after.gifts[0].qty,1);
  assert.equal(plan.cart.lines[0].qty,1);
  assert.equal(reviewAgain(c,additions,plan)?.lines.length,3);
  assert.equal(reviewAgain({...c,fee:1000},additions,plan),null);
  assert.equal(reviewAgain({...c,area:"another"},additions,plan),null);
  assert.equal(reviewAgain(c,[brown],plan),null);
  assert.equal(cartReview(c,[brown,brown]),null);
  assert.equal(cartReview(c,[{...brown,qty:2}]),null);
  assert.equal(cartReview(c,[{...black,qty:-1}]),null);
  assert.equal(cartReview(c,[{...black,option_id:"gone"}]),null);
});

test("shortage of 3 to 2 is explicit, includes the door and gifts, and cannot be replayed against stale stock", () => {
  const c=scenario([[cream,3]]);
  c.door=850;
  const amount=bill(c).total;
  const reduced={...c, store:{...c.store,products:[{...cream,order_limit:2}]}};
  assert.equal(amount,25000+4500+850);
  const plan=cartReview(reduced,"short");
  assert.ok(plan);
  assert.equal(plan.next.lines[0].qty,2);
  assert.equal(plan.after.total,amount-1500);
  assert.equal(plan.after.gifts[0].qty,1);
  assert.equal(c.cart.lines[0].qty,3);
  assert.equal(reviewAgain(c,"short",plan),null);
  assert.equal(reviewAgain({...reduced,cart:{...reduced.cart}},"short",plan),null);
  assert.equal(reviewAgain({...reduced,door:900},"short",plan),null);
  const gone={...c,store:{...c.store,products:[{...cream,available:false,order_limit:0}]}};
  assert.equal(reviewAgain(gone,"short",plan),null);
  const removal=cartReview(gone,"short");
  assert.ok(removal);
  assert.equal(removal.next.lines.length,0);
  assert.equal(removal.after.total,0);
  assert.equal(removal.after.gifts.length,0);
  const accepted=reviewAgain(reduced,"short",plan)!;
  assert.equal(accepted.lines[0].qty,2);
  assert.equal(reviewAgain({...reduced,cart:accepted},"short",plan),null);
});
