import test from "node:test";
import assert from "node:assert/strict";
import {buildCatalog} from "../src/catalog.ts";
import {search, searchOption} from "../src/find.ts";
import {marked, choicesFor, changeMark, type SavedChoices} from "../src/glass/marks.ts";
import type {StoreProduct} from "../src/model.ts";

const make = (id:string,name:string, variants:string[]=[],summary=""):StoreProduct=>({
  name,id,summary,price:1200,available:true,category_id:"face",tags:[],media:[],
  options:variants.map((value,index)=>({value,price:1200,id:id+index,media:[],available:true})),
});
const catalog=buildCatalog([
  make("hair","شامبو Dexe",["أسود","بني"]),
  make("blk","شامبو أسود"),
  make("foam","غسول",["مع فرشاة تنظيف","بدون فرشاة"]),
  make("oil","زيت اللوز فاتيكا"),
  make("also","كريم مرطب",[],"تركيبة تحتوي على زيت اللوز"),
  make("sun","واقي شمس"),
]);
const ids=(q:string)=>search(catalog,q).map(e=>e.product.id);
test("cross-script brands and sunscreen return identical products. A name beats incidental text",()=>{
  assert.deepEqual(ids("Vatika"),["oil"]);
  assert.deepEqual(ids("فاتيكا"),ids("Vatika"));
  assert.deepEqual(ids("ديكسي"),ids("DEXE"));
  assert.deepEqual(ids("sunscreen"),["sun"]);
  assert.deepEqual(ids("واقي شمس"),ids("sun screen"));
  assert.equal(ids("زيت اللوز")[0],"oil");
});
test("choose the requested option without combining two shades or including the negated one",()=>{
  for(const text of ["شامبو بني بدون أسود","بدي بني مو أسود","brown بدون black"]){
    assert.deepEqual(ids(text),["hair"]);
    assert.equal(searchOption(search(catalog,text)[0],text),"hair1");
  }
  assert.deepEqual(ids("شامبو بني أسود"),[]);
  const q="غسول دون فرشاة";
  assert.equal(searchOption(search(catalog,q)[0],q),"foam1");
});
test("saved shade IDs survive removing another shade and a legacy single selection",()=>{
  let m:SavedChoices={saved:["hair"],options:{hair:"hair1"}};
  m=changeMark(m,"hair","hair0");
  assert.equal(marked(m,"hair","hair1"),true);
  assert.deepEqual(choicesFor(m,"hair"),["hair0","hair1"]);
  m=changeMark(m,"hair","hair1");
  assert.equal(marked(m,"hair","hair1"),false);
  assert.deepEqual(choicesFor(m,"hair"),["hair0"]);
  m=changeMark(m,"hair","hair0");
  assert.deepEqual(m,{saved:[]});
});
