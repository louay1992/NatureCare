// The search of «كل المنتجات» and of the products entry, typed quickly over a catalogue of 4,603 products on a slowed
// processor, as the Android acceptance types it (tests/acceptance/android_catalogue_5200.py, search()): the old code is
// deleted a letter at a time, then the new one is typed. The search is a deferred value, so each key can interrupt the
// render of the rows of the one before; FlashList 2.3 changes its render stack while it renders, and a list fed straight
// from that render drew a row its data did not have («تعذّر عرض هذه الصفحة», Android 13, 22 December 2026). The rows now
// reach the list only from a finished render (src/live/storefront/useProductRows.ts).
//   1. No run ends in the error screen, whatever the gap between the keys.
//   2. Each search settles on its own product alone, with the right count.
//   3. An emptied field brings the whole list back from its top, with no blank row on the screen.
//   REVIEW_CATALOGUE_SEARCH=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// Optional: SEARCH_CPU (how many times slower, default 6), SEARCH_ROUNDS (default 1), SEARCH_COUNT_ONLY=1 (goes on after a
// failure and only counts; for measuring).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const total = 4603;
const code = (n) => "NCX" + String(n).padStart(5, "0");
const failure = "تعذّر عرض هذه الصفحة";
// The gaps in milliseconds between two deleted letters and between two typed ones: a held key, quick and slow fingers.
const gaps = [[0, 0], [15, 0], [30, 10], [45, 0], [60, 30], [80, 0], [100, 40], [130, 0], [170, 80], [220, 0], [280, 120], [350, 0]];

function createCatalogueSearchFixture() {
  return {
    install(target) {
      Object.assign(target, {
        categories: [{ id: "skin", name: "العناية بالبشرة" }], collections: [],
        products: Array.from({ length: total }, (_, i) => ({ id: "s" + i, name: `${code(i)} كريم العناية`, category_id: "skin", description: `وصف ${i}`,
          price: 45000, max_profit: 9000, max_order_qty: 10, media: [], popular_rank: null, fresh: false, summary: "عناية يومية بالبشرة" })),
      });
    },
  };
}

/** Runs in the page: the old text deleted letter by letter, the new one typed, then the longest wait of a key. */
async function typeOver([selector, value, [erase, type]]) {
  const field = [...document.querySelectorAll(selector)].find((node) => node.offsetParent);
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
  const pause = (ms) => new Promise((done) => setTimeout(done, ms));
  let slowest = 0;
  const key = async (text, gap) => {
    if (!field.isConnected) return;
    const due = performance.now() + gap;
    await pause(gap);
    set.call(field, text);
    field.dispatchEvent(new InputEvent("input", { bubbles: true }));
    slowest = Math.max(slowest, performance.now() - due);
  };
  for (let text = field.value; text; ) { text = text.slice(0, -1); await key(text, erase); }
  for (let i = 1; i <= value.length; i++) await key(value.slice(0, i), type);
  return Math.round(slowest);
}

/** Runs in the page: which products are on the screen, top to bottom, and the largest gap without one inside the list.
 *  A card counts when a tap can reach it: the entry stays drawn under the full list. */
function onScreen() {
  const reached = (node, box) => [0.2, 0.5, 0.8].some((x) => [0.1, 0.5, 0.9].some((y) =>
    node.contains(document.elementFromPoint(box.left + box.width * x, box.top + box.height * y))));
  const cards = [...document.querySelectorAll('[role="button"][aria-label*="NCX"], button[aria-label*="NCX"]')]
    .filter((node) => node.offsetParent).map((node) => ({ node, code: /NCX\d{5}/.exec(node.getAttribute("aria-label"))[0], box: node.getBoundingClientRect() }))
    .filter(({ node, box }) => box.height > 0 && box.bottom > 0 && box.top < innerHeight && reached(node, box))
    // Images, favourite, price editor and body are separate hit targets.
    // Count only reachable controls, but measure gaps between whole cards.
    .map(({ node, code, box }) => ({ code, box: node.closest('[data-testid^="shop-card-"],[data-testid^="catalog-card-"]')?.getBoundingClientRect() ?? box }))
    .sort((a, b) => a.box.top - b.box.top);
  let end = cards[0]?.box.top ?? 0, blank = 0;
  for (const { box } of cards) { blank = Math.max(blank, box.top - end); end = Math.max(end, box.bottom); }
  return { codes: [...new Set(cards.map((card) => card.code))].sort(), top: Math.round(cards[0]?.box.top ?? 0), end: Math.round(end), blank: Math.round(blank), height: innerHeight };
}

async function runCatalogueSearchReview({ page, shot, out, openAllProducts }) {
  const countOnly = process.env.SEARCH_COUNT_ONLY === "1", rate = Number(process.env.SEARCH_CPU || 6), rounds = Number(process.env.SEARCH_ROUNDS || 1);
  const report = { scope: "React Native Web export, synthetic server answers", products: total, cpu: rate, lists: {} };
  const button = (label) => page.getByRole("button", { name: label, exact: true });
  const cdp = await page.context().newCDPSession(page);
  const slow = (times) => cdp.send("Emulation.setCPUThrottlingRate", { rate: times });
  const failed = () => page.getByText(failure, { exact: true }).isVisible();
  const signIn = async () => {
    await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
    await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
    await button("تسجيل الدخول").click();
  };
  const lists = {
    all: { field: 'input[aria-label="بحث"]', open: () => openAllProducts(page) },
    entry: { field: 'input[data-testid="products-search"]', open: () => page.getByTestId("products-search").filter({ visible: true }).first().waitFor() },
  };
  const products = async () => {
    await page.getByRole("tab", { name: "المنتجات", exact: true }).click();
    await page.getByTestId("products-band").filter({ visible: true }).first().waitFor();
  };
  await signIn();
  await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor();
  for (const [name, list] of Object.entries(lists)) {
    const result = report.lists[name] = { searches: 0, crashed: 0, wrong: 0, crashedAt: [], wrongAt: [], slowestKey: 0 };
    let open = false;
    const start = async () => { await products(); await list.open(); await slow(rate); open = true; };
    const settles = async (check, what, at) => {
      const end = Date.now() + 20000;
      let seen;
      while (Date.now() < end) {
        if (await failed()) {
          result.crashed++; result.crashedAt.push(at);
          if (!countOnly) { await shot(`catalogue-search-${name}-failed`); assert.fail(`«${failure}» after a quick search in ${name}, ${what}, gaps ${at}`); }
          await slow(1);
          await page.reload(); // The session is kept: the app opens signed in.
          open = false;
          return false;
        }
        seen = await page.evaluate(onScreen);
        if (check(seen)) return true;
        await page.waitForTimeout(50);
      }
      result.wrong++; result.wrongAt.push([at, seen]);
      if (!countOnly) { await shot(`catalogue-search-${name}-wrong`); assert.fail(`${name}: ${what} never showed, gaps ${at}: ${JSON.stringify(seen)}`); }
      return true;
    };
    for (let round = 0; round < rounds; round++) for (const [index, gap] of gaps.entries()) {
      if (!open) await start();
      const target = code((index * 397 + round * 31 + 33) % total), at = gap.join("/");
      result.searches++;
      result.slowestKey = Math.max(result.slowestKey, await page.evaluate(typeOver, [list.field, target, gap]));
      if (!await settles((seen) => seen.codes.join() === target, target, at)) continue;
      if (index % 3) continue;
      // Emptied by the field alone: the whole list, from its first product, down to the bar with no blank row.
      result.searches++;
      result.slowestKey = Math.max(result.slowestKey, await page.evaluate(typeOver, [list.field, "", gap]));
      await settles((seen) => seen.codes[0] === code(0) && seen.codes.length >= (name === "all" ? 4 : 2) && seen.blank < 60, "the whole list", at);
    }
    await slow(1);
    if (open) await shot(`catalogue-search-${name}`);
    console.log("catalogue-search:", name, JSON.stringify(result));
  }
  fs.writeFileSync(path.join(out, "catalogue-search.json"), JSON.stringify(report, null, 2));
}

module.exports = { createCatalogueSearchFixture, runCatalogueSearchReview };
