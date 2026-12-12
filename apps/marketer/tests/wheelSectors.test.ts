import assert from "node:assert/strict";
import test from "node:test";
import { guaranteedGift, sectorAtPin, wheelPercent, wheelSectors, wheelStop } from "../src/live/plus/wheelSectors.ts";

const almost = (n: number, expected: number) => assert.ok(Math.abs(n - expected) < 1e-7, `${n} != ${expected}`);

test("the face uses the server's next-spin distribution and retains a tiny jackpot's true arc", () => {
  const sectors = wheelSectors([
    {id:"a", remaining:9, weight:0}, {id:"b", remaining:1, weight:.01},
    {id:"c", remaining:12, weight:99.99}, {id:"d", remaining:0},
  ]);
  assert.deepEqual(sectors.map(s => s.prize.id), ["b","c"]);
  almost(sectors[0].sweep, .036);
  almost(sectors[0].room, 0);
  almost(sectors[1].sweep, 359.964);
  almost(wheelSectors([{id:"only",remaining:1}])[0].sweep,360);
  assert.deepEqual(wheelSectors([{id:"none",remaining:0}]),[]);
});

test("all sectors tile the circle without gaps and their centres land under the pin", () => {
  for (let count = 1; count <= 12; count++) {
    const items = Array.from({length:count}, (_,i) => ({ id:String(i), remaining:(i+1)**2 }));
    const sum = items.reduce((n, p) => n + p.remaining, 0);
    const sectors = wheelSectors(items);
    almost(sectors[0].mid, 0);
    almost(sectors.at(-1)!.end - sectors[0].start, 360);
    for (const s of sectors) {
      if (s.rank) almost(s.start, sectors[s.rank - 1].end);
      almost(s.sweep, 360 * s.prize.remaining / sum);
      for (const current of [0, 12, 189.46, 8190.56]) {
        const stop = wheelStop(current, s.mid);
        assert.equal(sectorAtPin(stop,sectors.map(t=>t.start)),s.rank);
        assert.ok(stop >= current + 1440 && stop < current + 1800);
        almost((stop + s.mid) / 360, Math.round((stop + s.mid) / 360));
      }
    }
  }
});

test("the guaranteed box never hides another live sector or promotes an ordinary prize",()=>{
  const regular={id:"a",remaining:3,role:"regular",weight:0};
  const special={id:"b",remaining:1,role:"choice",weight:100};
  assert.equal(guaranteedGift([regular,special]),special);
  assert.equal(guaranteedGift([{...special,role:"grand"}])?.role,"grand");
  assert.equal(guaranteedGift([{...regular,weight:0.000001},special]),undefined);
  assert.equal(guaranteedGift([{...regular,weight:5}]),undefined);
  assert.equal(guaranteedGift([{...special,weight:0}]),undefined);
});

test("the live reading follows the pin at boundaries and does not round a tiny chance to certainty",()=>{
  assert.equal(sectorAtPin(0,[]),-1);
  assert.equal(sectorAtPin(45,[-45,45,135,225]),0);
  assert.equal(sectorAtPin(45.001,[-45,45,135,225]),3);
  assert.equal(sectorAtPin(-405,[-45,45,135,225]),1);
  assert.equal(wheelPercent(.001),"أقل من 0.01٪");
  assert.equal(wheelPercent(99.999),"أكثر من 99.99٪");
  assert.equal(wheelPercent(5),"5٪");
  assert.equal(wheelPercent(100),"100٪");
});
