"use strict";
/* Deadline Guard offline tests: node test.js */
const assert = require("node:assert");
const { seedData, stepState, deadlineState, escalationMessage, suggestOwner } =
  require("./app.js");

let n = 0;
const eq = (a, b, msg) => { assert.strictEqual(a, b, msg); n++; };

/* Auto-tagging: the human-step guesses the demo relies on */
eq(suggestOwner("Parent signature on consent form").owner, "parent");
eq(suggestOwner("Get the form signed by Papa").owner, "parent");
eq(suggestOwner("Ask teacher to review draft").owner, "teacher");
eq(suggestOwner("Teacher signature on the form").owner, "teacher", "teacher beats parent");
eq(suggestOwner("Pay exam fees").owner, "money");
eq(suggestOwner("Pay for chart paper").owner, "money", "money beats buy");
eq(suggestOwner("Buy chart paper and glue").owner, "buy");
eq(suggestOwner("Record the demo video").owner, "me");
eq(suggestOwner("").owner, "me");
eq(suggestOwner("Parent signature").matched, "signature", "guess explains itself");

/* Seed regression: danger levels from kickoff night still hold */
const now = new Date();
const { deadlines } = seedData(now);
const byTitle = Object.fromEntries(deadlines.map((d) => [d.title, d]));
eq(deadlineState(byTitle["Exam form + fees"], now).level, "miss");
eq(deadlineState(byTitle["Hackathon submission"], now).level, "nudge");

/* Human steps get warned earlier than own steps on the same deadline */
const d = byTitle["Science fair entry"];
const teacher = d.steps.find((s) => s.owner === "teacher");
const mine = d.steps.find((s) => s.owner === "me");
assert.ok(stepState(d, teacher, now).daysLeft < stepState(d, mine, now).daysLeft,
  "teacher step safe-date is earlier than my step"); n++;

/* Escalation message names step, deadline and safe date */
const msg = escalationMessage(byTitle["Exam form + fees"],
  byTitle["Exam form + fees"].steps[0], now);
assert.ok(msg.includes("Pay exam fees") && msg.includes("Exam form + fees")); n++;

console.log(`PASS ${n}/${n} assertions`);
