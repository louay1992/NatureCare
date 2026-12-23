const { test } = require("node:test");
const assert = require("node:assert/strict");

const read = async (overrides = {}, unavailable = false) => {
  const { readPolicy } = await import("../console-express-settings.js");
  const fields = new URLSearchParams({
    starts: "09:00",
    closes: "21:00",
    duration: "180",
    reply: "10",
    depart: "30",
    capacity: "1",
    factor: "2",
    weekdays: "0",
    travel: "",
    customer_wait: "20",
    reminder: "5",
    cooldown: "5",
    alert_minutes: "30",
    urgent_minutes: "10",
    ...overrides,
  });
  return readPolicy(
    fields,
    { updated: "v1", events: ["followup"] },
    "area1",
    unavailable,
  );
};

test("Express accepts Arabic and Persian digits and preserves the SQL end-of-day bound", async () => {
  const { errors, values: v } = await read({
    starts: "00:00",
    closes: "00:00",
    duration: "۱۲۰",
    factor: "١٫٢٥",
    cooldown: "٠",
    capacity: "٢٠",
    support: "+٩٦٣ ٩٣٣-٠٠٠-٠٠٠",
  });
  assert.deepEqual(errors, {});
  assert.equal(v.area, "area1");
  assert.equal(v.updated, "v1");
  assert.equal(v.starts, 0);
  assert.equal(v.closes, 1440);
  assert.equal(v.duration, 120);
  assert.equal(v.factor, 1.25);
  assert.equal(v.cooldown, 0);
  assert.equal(v.travel, null);
  assert.equal(v.capacity, 20);
  assert.equal(v.support, "+963933000000");
  assert.deepEqual(v.events, ["followup"]);
});

test("Express fee preview rounds only the difference up and avoids floating point overshoot", async () => {
  const { feePreview } = await import("../console-express-settings.js");
  assert.deepEqual(feePreview(300, 1.1), { fast: 330, extra: 30 });
  assert.deepEqual(feePreview("101", 1.5), { fast: 152, extra: 51 });
  assert.deepEqual(feePreview("100.25", 2), { fast: 201.25, extra: 101 });
  assert.equal(feePreview(0, 2), null);
});

test("Express validates the offending field, including hidden groups and the travel limit", async () => {
  for (const [key, value] of Object.entries({
    reply: "30",
    depart: "180",
    closes: "08:30",
    duration: "800",
    capacity: "21",
    factor: "1.001",
    cooldown: "",
    customer_wait: "0",
    reminder: "-1",
    travel: "0",
    urgent_minutes: "30",
    support: "++963933000000",
  }))
    assert.ok((await read({ [key]: value })).errors[key], key);
  assert.ok(
    !(await read({ require_fast: "on", messages: "on", customer_wait: "30" }))
      .errors.customer_wait,
  );
  assert.ok((await read({ backups: "abc", blocked: "abc" })).errors.backups);
  assert.ok((await read({ pin_required: "on" })).errors.messages);
  assert.deepEqual(
    (await read({ travel: "20", factor: "5", duration: "720" })).errors,
    {},
  );
});

test("A disabled transport must not blank the saved message configuration", async () => {
  const { values, errors } = await read({ reminder: "" }, true);
  assert.deepEqual(errors, {});
  for (const key of [
    "reminder",
    "events",
    "messages",
    "require_regular",
    "require_fast",
    "pin_required",
    "contact",
    "support",
  ])
    assert.equal(Object.hasOwn(values, key), false, key);
});
