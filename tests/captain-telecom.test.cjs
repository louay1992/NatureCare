const { test } = require("node:test");
const assert = require("node:assert/strict");
const { bootstrap, id } = require("./database-fixture.cjs");
const { seedTelecom } = require("./telecom-ledger-fixture.cjs");
test("Captain telecom posts to custody once, reverses once and reconciles independently", async () => {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite({ postgresqlconf: "shared_buffers=4MB" });
  try {
    await bootstrap(db);
    const { as, uid, one, reset, provider, version } = await seedTelecom(db);
    const who = id(987);
    await db.exec(`insert into warehouses(id,name) values('${id(988)}','TC');
    insert into captains(id,name,email,warehouse_id,auth_user_id) values('${who}','Sami','tc-ledger-captain@test','${id(988)}','${uid("captain")}');
    update settings set value='ل.س' where key='currency'`);
    const home = () => one("select captain_telecom_home_v2()");
    const reserve = (n, actor = uid("captain")) =>
      one("select captain_telecom_reserve($1,'mtn',1000,'0999000111',$2,$3)", [id(n), version, actor]);
    const check = async (expected, count) => {
      await as("captain");
      assert.equal((await home()).available, expected);
      assert.equal((await one("select captain_account_overview()")).telecom, expected);
      await reset();
      assert.equal(Number(await one("select balance from captain_balances where captain_id=$1", [who])), expected);
      assert.equal(
        Number(
          await one("select count(*) from naturecare_private.custody_entries where captain_id=$1 and kind='telecom'", [who]),
        ),
        count,
      );
      assert.equal(
        Number(await one("select count(*) from naturecare_private.ledger_entries where user_id=$1", [uid("captain")])),
        0,
      );
      const audit = await one("select naturecare_private.custody_audit_snapshot()");
      assert.equal(audit.captains.find((c) => c.captain_id === who)?.state, "matched", JSON.stringify(audit));
    };
    await as("marketer");
    await assert.rejects(home, /الكابتن/);
    await as("captain");
    await assert.rejects(() => reserve(801, uid("marketer")), /الحساب/);
    assert.equal((await home()).tariffs[0].price, 110000);
    for (const [n, status] of [
      [801, "reject"],
      [802, "accept"],
    ]) {
      await as("captain");
      const order = await reserve(n);
      assert.equal(order.balance_after, 110000);
      assert.deepEqual(await reserve(n), order);
      await assert.rejects(() => reserve(n + 10), /مطابق/);
      await check(110000, n === 801 ? 1 : 3);
      const transfer = await one("select id from naturecare_private.telecom_transfers where request_id=$1", [id(n)]);
      for (let i = 0; i < 2; i++)
        await one("select telecom_settle($1,$2,$3,$4,null)", [transfer, provider, status, "ord" + n]);
      await as("captain");
      assert.equal((await one("select captain_telecom_status($1)", [id(n)])).status, status);
      assert.equal((await one("select captain_telecom_history_v2()"))[0].request_id, id(n));
      await as("marketer");
      assert.equal(await one("select telecom_status($1)", [id(n)]), null);
      if (status === "accept") {
        await check(110000, 3);
        for (let i = 0; i < 2; i++)
          await one("select naturecare_private.telecom_reverse($1,$2,false)", [transfer, uid("admin")]);
      }
      await check(0, n === 801 ? 2 : 4);
    }
    await one("select naturecare_private.rebuild_custody()");
    await check(0, 4);
    await db.query("update captains set active=false where id=$1", [who]);
    await as("captain");
    await assert.rejects(home, /الكابتن/);
  } finally {
    await db.close();
  }
});
