import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { blankChoice } from "../src/live/storefront/checkoutOptions.ts";
import { empty } from "../src/live/natureAi/message.ts";

function fixture() {
  const calls = { profits: 0, options: 0, policies: 0, quotes: 0, checks: 0 };
  const mocks: Record<string, unknown> = {
    "expo-crypto": { CryptoDigestAlgorithm: {}, digestStringAsync: async (_: unknown, s: string) => s },
    "../account": { savedProfits: async () => { calls.profits++; return {}; } },
    "../api": {
      service: {
        checkoutOptions: async () => { calls.options++; return {}; },
        quote: async () => { calls.quotes++; return { items: [] }; },
      },
      rpc: async (name: string) => { assert.equal(name, "express_areas"); calls.policies++; return {}; },
    },
    "../storefront/availabilityService": { availabilityService: { check: async () => { calls.checks++; } } },
    "../storefront/checkoutOptions": { hasChoices: () => false, isShipping: () => false },
    "../storefront/expressLive": { serviceChoice: () => ({}) },
    "./review": {
      checkChoice() {}, prepare: () => ({ items: [] }), checkQuote: () => [], checkStock() {}, ReviewProblem: Error,
    },
  };
  const source = readFileSync(new URL("../src/live/natureAi/saleService.ts", import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {} as typeof import("../src/live/natureAi/saleService.ts");
  runInNewContext(code, { exports, require: (name: string) => mocks[name] });
  const calculate = (reads?: ReturnType<typeof exports.comparisonReads>) =>
    exports.saleService.calculate({ ...empty(), area: "a" }, new Map(), blankChoice(), [], false, reads);
  return { calls, calculate, comparison: exports.comparisonReads };
}

test("a comparison shares three reads within one action only and rechecks every independent quote and stock", async () => {
  const old = fixture(), group = fixture();
  const reads = group.comparison("a", false);
  for (let i = 0; i < 4; i++) await old.calculate();
  await group.calculate(reads);
  await Promise.all([group.calculate(reads), group.calculate(reads)]);
  await group.calculate(reads);
  assert.deepEqual(old.calls, { profits: 4, options: 4, policies: 4, quotes: 4, checks: 4 });
  assert.deepEqual(group.calls, { profits: 1, options: 1, policies: 1, quotes: 4, checks: 4 });
  await group.calculate(); // Fresh confirmation.
  assert.deepEqual(group.calls, { profits: 2, options: 2, policies: 2, quotes: 5, checks: 5 });
});

test("comparison reads cannot cross regions or seller roles", async () => {
  const { calls, calculate, comparison } = fixture();
  await assert.rejects(calculate(comparison("b", false)));
  await assert.rejects(calculate(comparison("a", true)));
  assert.equal(Object.values(calls).reduce((a, b) => a + b), 0);
});
