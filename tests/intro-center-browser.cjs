// Isolated browser smoke test. Network and all owner actions stay local.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ["--autoplay-policy=no-user-gesture-required"],
  });
  try {
    const p = await browser.newPage({ viewport: { width: 1200, height: 940 } });
    const errors = [];
    p.on("pageerror", (err) => errors.push(err.message));
    await p.route("**/*", (r) => {
      const path = new URL(r.request().url()).pathname;
      if (path === "/")
        return r.fulfill({
          contentType: "text/html",
          body: '<!DOCTYPE html><html dir="rtl" lang="ar"><meta charset="utf-8"><link rel="stylesheet" href="/console.css"><link rel="stylesheet" href="/console-intros.css"><body><div id="page"></div></body></html>',
        });
      if (
        [
          "/console.css",
          "/console-intros.css",
          "/console-intros.js",
          "/console-assets/dawn.mp4",
        ].includes(path) ||
        // The button at work comes from console-feedback.js, with the modules it reads.
        /^\/[\w-]+(?:\/[\w-]+)*\.js$/.test(path)
      )
        return r.fulfill({ path: "." + path });
      return r.abort();
    });
    await p.goto("http://localhost/");
    await p.evaluate(async () => {
      const { createIntroCenter } = await import("/console-intros.js");
      const data = {
        library: [],
        slots: [],
        revision: 0,
        metrics: [],
        undo: [],
      };
      window.calls = [];
      const ui = createIntroCenter({
        client: {
          storage: {
            from: () => ({
              upload: async (name, blob) => {
                window.size = blob.size;
                return {};
              },
              createSignedUrl: async () => ({
                data: { signedUrl: "/console-assets/dawn.mp4" },
              }),
            }),
          },
          async rpc(name, { p_action: op, p_input: input }) {
            window.calls.push({ op, input });
            if (op === "register")
              data.library.push({
                ...input,
                duration_ms: input.duration,
                uploaded_at: Date.now(),
              });
            if (op === "set") {
              data.slots = input.apps.map((app) => ({ ...input, app }));
              data.undo = input.apps;
              data.revision++;
            }
            if (op === "off") data.slots = [];
            return { data };
          },
        },
        verifyOwner: async () => true,
        confirm: async () => true,
      });
      document.querySelector("#page").append(ui.root);
      await ui.reload();
    });
    p.setDefaultTimeout(14000);
    const el = (k) => p.locator('[data-ic="' + k + '"]');
    await el("sample").click();
    await p.locator("#ic-draft").waitFor();
    assert(await el("save").isDisabled());
    const play = () => p.locator(".ic-player video").evaluate((v) => v.play());
    await play();
    await el("save").click();
    await el("film").waitFor();
    assert.equal(
      await p.evaluate(() => window.size),
      fs.statSync("console-assets/dawn.mp4").size,
    );
    assert(await el("set").isDisabled());
    await play();
    await p.locator("#ic-extra input[value=supervisor]").check();
    await el("set").click();
    await el("undo").waitFor();
    assert.deepEqual(await p.evaluate(() => window.calls.at(-1).input.apps), [
      "marketer",
      "supervisor",
    ]);
    await p.locator("[data-key=captain]").click();
    assert.equal(await p.locator("#ic-freq").inputValue(), "film");
    await p.locator("#ic-slot").selectOption("trial");
    await p.locator("#ic-phone").fill("0933000111");
    await el("set").click();
    assert.deepEqual(await p.evaluate(() => window.calls.at(-1).input.apps), [
      "captain",
    ]);
    await el("off").click();
    assert.equal(await p.evaluate(() => window.calls.at(-1).op), "off");
    for (const width of [1200, 375]) {
      await p.setViewportSize({ width, height: 900 });
      if (process.env.INTRO_QA)
        await p.screenshot({
          path: process.env.INTRO_QA + width + ".png",
          fullPage: true,
        });
      assert(
        await p
          .locator(".nc-intros")
          .evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
      );
    }
    assert.deepEqual(errors, []);
    console.log("Intro console passed");
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
