#!/usr/bin/env node

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { acceptedAdvisories, evaluate } = require("./check-npm-audit");

const policy = {
  advisory_dispositions: [
    { advisory: "GHSA-gcqx-w48m-w2h4", dependency: "deepmerge", disposition: "accepted_unused_build_dependency" },
    { advisory: "GHSA-w3rx-r6r6-pgpr", dependency: "image-size", disposition: "outside_affected_range" },
  ],
};
const deepmerge = { url: "https://github.com/advisories/GHSA-gcqx-w48m-w2h4", severity: "high", title: "Prototype pollution" };
const imageSize = { url: "https://github.com/advisories/GHSA-w3rx-r6r6-pgpr", severity: "high", title: "DoS" };
const ws = { url: "https://github.com/advisories/GHSA-37g9-w4hg-h9qr", severity: "high", title: "Memory exhaustion" };
const report = (vulnerabilities) => ({ vulnerabilities, metadata: { vulnerabilities: {} } });

test("only accepted_* dispositions in the policy are allowlisted", () => {
  assert.deepEqual([...acceptedAdvisories(policy)], ["GHSA-gcqx-w48m-w2h4 deepmerge"]);
});

test("the repository policy file loads and its allowlist entries are well formed", () => {
  for (const entry of acceptedAdvisories()) {
    assert.match(entry, /^GHSA(-[23456789cfghjmpqrvwx]{4}){3} \S+$/);
  }
});

test("accepts a reviewed advisory and its transitive dependents", () => {
  const result = evaluate(report({
    deepmerge: { severity: "high", via: [deepmerge] },
    "@svgr/plugin-svgo": { severity: "high", via: ["deepmerge"] },
  }), policy);
  assert.deepEqual(result.failures, []);
  assert.deepEqual(result.accepted, ["deepmerge GHSA-gcqx-w48m-w2h4"]);
});

test("fails on an unreviewed high advisory", () => {
  const result = evaluate(report({ ws: { severity: "high", via: [ws] } }), policy);
  assert.equal(result.failures.length, 1);
  assert.match(result.failures[0], /^ws high .*GHSA-37g9-w4hg-h9qr/);
});

test("fails on a critical advisory", () => {
  const result = evaluate(report({ x: { severity: "critical", via: [{ ...ws, severity: "critical" }] } }), policy);
  assert.equal(result.failures.length, 1);
});

test("does not accept a recorded disposition that is not an acceptance", () => {
  const result = evaluate(report({ "image-size": { severity: "high", via: [imageSize] } }), policy);
  assert.equal(result.failures.length, 1);
});

test("binds an acceptance to the exact package", () => {
  const result = evaluate(report({ other: { severity: "high", via: [deepmerge] } }), policy);
  assert.equal(result.failures.length, 1);
});

test("ignores moderate, low and info advisories", () => {
  const result = evaluate(report({
    a: { severity: "moderate", via: [{ ...ws, severity: "moderate" }] },
    b: { severity: "low", via: [{ url: "u", severity: "low" }] },
    c: { severity: "info", via: [{ url: "u", severity: "info" }] },
  }), policy);
  assert.deepEqual(result.failures, []);
});

test("fails when npm audit errored or produced no report", () => {
  assert.equal(evaluate({ error: { code: "ENOLOCK" } }, policy).failures.length, 1);
  assert.equal(evaluate({}, policy).failures.length, 1);
  assert.equal(evaluate(null, policy).failures.length, 1);
});
