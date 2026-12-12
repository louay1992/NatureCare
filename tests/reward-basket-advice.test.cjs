const {test}=require("node:test");
const assert=require("node:assert/strict");
const {company,id}=require("./goals-fixture.cjs");

test("reward advice is a private, provisional, non-binding quote for both checkouts",async t=>{
  const c=await company("basketadvice");
  const {raw,call,who}=c;
  let seq=3300;
  const key=()=>id(seq++);
  const issue=async(kind,value,terms)=>{
    const campaign=await call("admin","select admin_reward_wheel_create($1)",[JSON.stringify({
      operation:key(),title:kind,starts_at:new Date(Date.now()-3600000).toISOString(),
      ends_at:new Date(Date.now()+86400000).toISOString(),condition:"orders",threshold:1,spins_per_member:1,
      prizes:[{kind,label:kind,value,quantity:2,terms:{valid_days:30,channels:["customer","personal"],...terms}}]
    })]);
    await call("admin","select admin_reward_wheel_set_state($1,'active')",[campaign]);
    await c.sell("Mira",key());
    const state=await call("Mira","select marketer_reward_wheel()");
    const result=await call("Mira","select marketer_spin_reward_wheel($1,$2)",[campaign,state.next_request]);
    await call("admin","select admin_reward_wheel_set_state($1,'closed')",[campaign]);
    return result.draw.id;
  };
  const line=(product=1,qty=1)=>({product_id:id(product),qty,profit:2});
  const suggest=({role="Mira",items=[line()],area=null,province=null,channel="customer",team=null,selected=null}={})=>
    call(role,"select marketer_reward_advice($1,$2,$3,$4,$5,$6)",[channel,JSON.stringify(items),area,province,team,selected]);
  try{
    await c.marketer("Mira",key(),key(),"Mira","0900000301",c.teams.A,"sup");
    await c.marketer("Rana",key(),key(),"Rana","0900000302",c.teams.A,"sup");
    await raw("insert into subscription_owners(user_id) values($1)",[who("admin").uid]);
    await raw("update commerce_settings set personal_orders_enabled=true where id");
    assert.equal(await suggest(),null);
    const delivery=await issue("delivery_min",1,{min_products:125.25,provinces:[c.province]});
    await t.test("administrative price from real quote, no team margin, profit or fee, quantity counted",async()=>{
      const hint=await suggest();
      assert.equal(hint.status,"near");
      assert.equal(hint.missing,25.25);
      assert.deepEqual(Object.keys(hint).sort(),["missing","status","voucher"]);
      assert.equal(hint.voucher.id,delivery);
      assert.equal(await suggest({items:[line(4)]}),null);
      assert.equal((await suggest({items:[line(1,2)]})).status,"provisional");
      assert.equal((await suggest({items:[line(1,2)],area:c.area})).status,"ready");
      assert.equal((await suggest({items:[line(4)],selected:delivery})).missing,75.25);
      const personal=await suggest({items:[{product_id:id(1),qty:1}],area:c.area,channel:"personal",team:c.teams.A});
      assert.equal(personal.missing,25.25);
      assert.equal((await suggest({items:[{product_id:id(1),qty:2}],area:c.area,channel:"personal"})).status,"ready");
      await assert.rejects(suggest({channel:"personal",team:c.teams.B}),/فريق/);
    });
    await t.test("no cross-member or anonymous rights and no embedded second voucher",async()=>{
      assert.equal(await suggest({role:"Rana"}),null);
      assert.deepEqual(await suggest({role:"Rana",selected:delivery}),{status:"unavailable"});
      assert.equal((await raw("select has_function_privilege('anon','public.marketer_reward_advice(text,jsonb,uuid,uuid,uuid,uuid)','EXECUTE') as allowed"))[0].allowed,false);
      await assert.rejects(suggest({items:[line(),{reward_voucher:delivery}]}),/بنود/);
    });
    const percent=await issue("invoice_percent",10,{max_invoice:150});
    const fixed=await issue("product_amount",50,{min_unit:100});
    const gift=await issue("gift_min",1,{min_products:80,product_id:id(4),units:2});
    const credit=await issue("product_credit",10,{products:[id(4)],channels:["personal"]});
    await t.test("active beats near, explicit selection preserved, inclusive max, single-unit threshold and channel",async()=>{
      assert.equal((await suggest()).voucher.id,percent);
      assert.equal((await suggest({selected:delivery})).status,"near");
      assert.equal((await suggest({selected:percent,items:[line(),line(4)],area:c.area})).status,"ready");
      assert.equal((await suggest({selected:percent,items:[line(1,2)],area:c.area})).status,"over");
      assert.equal((await suggest({selected:fixed,items:[line(4,2)]})).status,"product");
      assert.equal((await suggest({selected:credit,items:[line(4)]})).status,"unavailable");
      assert.equal((await suggest({selected:credit,items:[line(4)],channel:"personal",area:c.area})).status,"ready");
      assert.equal((await suggest({selected:credit,items:[line()],channel:"personal",area:c.area})).status,"product");
    });
    await t.test("gift shares stock with purchased units, no voucher is consumed and no inventory reserved",async()=>{
      const check=()=>suggest({selected:gift,items:[line(4,2)],area:c.area});
      assert.equal((await check()).status,"ready");
      await raw("update stock set qty=3 where warehouse_id=$1 and product_id=$2",[id(3),id(4)]);
      assert.equal((await check()).status,"unavailable");
      assert.equal((await raw("select count(*)::int n from stock_reservations where reward_order_id is not null"))[0].n,0);
      assert.ok((await call("Mira","select marketer_reward_vouchers()")).every(v=>v.state==="active"));
    });
    await t.test("expired voucher, other province and product offers never yield an apply action",async()=>{
      await raw("update naturecare_private.reward_vouchers set expires_at=now()-interval '1 second' where id=$1",[gift]);
      assert.equal((await suggest({selected:gift})).status,"unavailable");
      await c.as("admin");
      const outside=await c.save("province",null,{name:"Homs"});
      const outsideVoucher=await issue("delivery_min",1,{min_products:90,provinces:[outside]});
      assert.equal((await suggest({selected:outsideVoucher,area:c.area})).status,"coverage");
      await call("admin","select admin_save_offer(null,$1)",[JSON.stringify({title:"عرض خصم",kind:"discount",scope:"products",
        product_ids:[id(1)],discount_type:"percent",discount_value:20,starts_at:new Date(Date.now()-3600000).toISOString(),
        ends_at:new Date(Date.now()+86400000).toISOString(),active:true})]);
      assert.deepEqual(await suggest({items:[line(),line(4)]}),{status:"offer"});
      assert.deepEqual(await suggest({channel:"personal",items:[line(),line(4)]}),{status:"offer"});
    });
  }finally{await c.db.close();}
});
