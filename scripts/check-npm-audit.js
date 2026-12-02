#!/usr/bin/env node
// Judge an `npm audit --json` report: fail on any high or critical advisory,
// except an (advisory, package) pair that dependency-security-policy.json
// records with an accepted_* disposition. Transitive entries only name
// packages; every root advisory must be accepted for the audit to pass. A
// missing, malformed or errored report fails, so a failed `npm audit`
// invocation can never pass.
//
// Usage: npm audit --json > report.json || true
//        node scripts/check-npm-audit.js < report.json

const fs = require("node:fs");
const securityPolicy = require("./dependency-security-policy.json");

const FAILING = new Set(["high", "critical"]);

function acceptedAdvisories(policy = securityPolicy) {
  return new Set(
    (policy.advisory_dispositions ?? [])
      .filter(({ disposition }) => String(disposition).startsWith("accepted_"))
      .map(({ advisory, dependency }) => `${advisory} ${dependency}`),
  );
}

function advisoryId(via) {
  const match = /GHSA(-[23456789cfghjmpqrvwx]{4}){3}/.exec(String(via.url ?? via.source));
  return match ? match[0] : String(via.url ?? via.source);
}

function evaluate(report, policy = securityPolicy) {
  if (report?.error || typeof report?.metadata?.vulnerabilities !== "object") {
    return {
      failures: [`npm audit did not produce a report: ${JSON.stringify(report?.error ?? "no metadata")}`],
      accepted: [],
    };
  }
  const allowed = acceptedAdvisories(policy);
  const failures = [];
  const accepted = [];
  for (const [name, vulnerability] of Object.entries(report.vulnerabilities ?? {})) {
    for (const via of vulnerability.via ?? []) {
      if (typeof via === "string") continue; // transitive: resolved through its own entry
      if (!FAILING.has(via.severity)) continue;
      const id = advisoryId(via);
      if (allowed.has(`${id} ${name}`)) accepted.push(`${name} ${id}`);
      else failures.push(`${name} ${via.severity} ${via.url ?? id} ${via.title ?? ""}`.trim());
    }
  }
  return { failures, accepted: [...new Set(accepted)] };
}

module.exports = { acceptedAdvisories, evaluate };

if (require.main === module) {
  let report;
  try {
    report = JSON.parse(fs.readFileSync(0, "utf8")); // the report on stdin
  } catch (error) {
    console.log(`::error::cannot read npm audit report: ${error.message}`);
    process.exit(1);
  }
  const { failures, accepted } = evaluate(report);
  for (const item of accepted) console.log(`::warning::accepted reviewed advisory: ${item}`);
  for (const item of failures) console.log(`::error::${item}`);
  if (failures.length) process.exit(1);
  console.log(`npm audit: no unreviewed high or critical advisories (${accepted.length} accepted).`);
}
