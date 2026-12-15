// Use the web journey's isolated backend and a fresh supervisor session, never a real account.
// TEAM_ACCESS=1 DEVICE=android node tests/e2e/web-journeys.cjs <dist/marketer> <shots> <netlify.toml>
const assert = require("node:assert/strict");
module.exports = async function teamAccess({ page, tap, tab, button, reveal, shot }) {
  page.setDefaultTimeout(15000);
  const id = (name) => page.getByTestId(name);
  const hub = id("supervisor-team-entry");
  const centerOf = async (loc) => {
    await loc.waitFor();
    const r = await loc.boundingBox();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  };
  const drag = async (dx, dy, hold = 0, from = hub) => {
    const start = await centerOf(from);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.waitForTimeout(hold);
    await page.mouse.move(start.x + dx, start.y + dy, { steps: 15 });
    if (from === plus) {
      await hub.waitFor({ state: "detached" });
      await page.waitForTimeout(400);
    }
    await page.mouse.up();
  };
  const closeTeam = async () => {
    await tap(id("supervisor-team-close"));
    await id("supervisor-app").waitFor({ state: "hidden" });
    await page.waitForTimeout(530);
  };
  const change = async (mode) => {
    await tap(tab("حسابي"));
    const link = page.getByText("الوصول إلى فريقي", { exact: true }).filter({ visible: true }).first();
    await reveal(link);
    await tap(link);
    await tap(id("access-" + mode));
    await shot("settings-" + mode);
    await tap(
      page
        .getByRole("button", { name: /مراجعة/ })
        .filter({ visible: true })
        .last(),
    );
    await tap(button("اعتماد الطريقة"));
    await id("access-" + mode).waitFor({ state: "hidden" });
    await page.waitForTimeout(520);
    await tap(tab("الرئيسية"));
    await page.waitForTimeout(850);
  };
  await hub.waitFor();
  // A tap aimed at the old location used to land on a product once Plus stopped introducing itself.
  if (page.viewportSize().width >= 360) {
    const intro = id("portal-intro");
    await intro.waitFor();
    const before = await centerOf(hub);
    const box = await intro.boundingBox();
    assert.ok(box.x + box.width <= before.x - 36 || box.y + box.height <= before.y - 36 || box.y >= before.y + 36);
    await intro.waitFor({ state: "hidden" });
    await page.waitForTimeout(300);
    const after = await centerOf(hub);
    assert.ok(Math.hypot(after.x - before.x, after.y - before.y) < 0.5, "team entry stays under the finger after the introduction");
  }
  await shot("home");
  const plus = id("portal-logo").first();
  let h = await centerOf(hub),
    p = await centerOf(plus);

  assert.ok(Math.hypot(h.x - p.x, h.y - p.y) > 68);
  await tap(hub);
  await id("supervisor-app").waitFor();
  await closeTeam();
  await drag(0, 0, 550);
  await id("orbit-requests").waitFor();
  await shot("orbit");
  for (const key of ["requests", "members", "finance"]) {
    const fits = await id("orbit-" + key).evaluate((node) => {
      const label = node.lastElementChild;
      if (!label || !label.textContent) return false;
      const span = document.createElement("span");
      span.textContent = label.textContent;
      Object.assign(span.style, {
        fontFamily: getComputedStyle(label).fontFamily, fontSize: "18px", whiteSpace: "nowrap",
        position: "absolute", visibility: "hidden",
      });
      // Largest caption (16) at the Android font multiplier cap (1.1), rounded up.
      document.body.appendChild(span);
      const width = span.getBoundingClientRect().width;
      span.remove();
      return width <= node.clientWidth && label.scrollWidth <= label.clientWidth;
    });
    assert.ok(fits, key + " label fits at the largest caption size");
  }
  await tap(id("orbit-requests"));
  await id("members-directory").waitFor();
  await closeTeam();
  await drag(-144, 0, 500);
  await id("manage-finance").waitFor();
  await shot("finance");
  await closeTeam();
  await drag(-102, -102, 480);
  await id("members-directory").waitFor();
  await closeTeam();
  await change("leaf");
  await drag(-56, 0);
  await id("peek-summary").waitFor();
  await shot("peek");
  await tap(id("peek-summary"));
  await id("supervisor-app").waitFor();
  await closeTeam();
  await drag(-148, 0);
  await id("supervisor-app").waitFor();
  await closeTeam();
  await change("flip");
  await hub.waitFor({ state: "detached" });
  const twice = async (loc) => {
    const at = await centerOf(loc);
    await page.mouse.dblclick(at.x, at.y, { delay: 65 });
  };
  await twice(tab("الرئيسية"));
  await id("supervisor-app").waitFor();
  await shot("flip");
  await twice(id("tab-home"));
  await id("supervisor-app").waitFor({ state: "hidden" });
  await page.reload();
  await tab("الرئيسية").waitFor();
  await page.waitForTimeout(700);
  assert.equal(await hub.count(), 0);
  await twice(tab("الرئيسية"));
  await id("supervisor-app").waitFor();
  await closeTeam();
  await change("orbit");
  await hub.waitFor();
  await page.waitForTimeout(800);
  h = await centerOf(hub);
  p = await centerOf(plus);
  await drag(h.x - p.x, h.y - p.y, 650, plus);
  await page.waitForTimeout(1800);
  h = await centerOf(hub);
  p = await centerOf(plus);
  assert.ok(p.x > 100, "Plus moved and did not return to its default side");
  assert.ok(Math.hypot(h.x - p.x, h.y - p.y) > 60);
  await shot("after-drop");
  await tap(plus);
  await hub.waitFor({ state: "hidden" });
  await shot("plus");
};
