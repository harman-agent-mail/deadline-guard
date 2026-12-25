"use strict";
/* Deadline Guard offline tests: node test.js */
const assert = require("node:assert");
const { seedData, stepState, deadlineState, escalationMessage, suggestOwner,
  openStepsByDanger, summaryCounts, previewDate, weeklyDigest,
  exportData, parseImport, editDeadline, dateInputValue } =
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

/* Escalation picker order + board summary */
const rows = openStepsByDanger(deadlines, now);
assert.ok(rows.length > 1 && rows.every((r, i) => i === 0 || rows[i-1].state.daysLeft <= r.state.daysLeft),
  "open steps sorted most dangerous first"); n++;
eq(rows[0].deadline.title, "Exam form + fees");
const counts = summaryCounts(deadlines, now);
eq(counts.miss + counts.urgent + counts.nudge + counts.calm, deadlines.length);
assert.ok(counts.humanOpen > 0 && counts.humanOpen <= counts.open, "human steps counted"); n++;

/* Look-ahead preview: same step escalates as the preview date moves,
   stored data untouched (previewDate is pure) */
const sci = byTitle["Science fair entry"];
const sciTeacher = sci.steps.find((s) => s.owner === "teacher");
eq(stepState(sci, sciTeacher, previewDate(now, 0)).level, "calm");
eq(stepState(sci, sciTeacher, previewDate(now, 4)).level, "nudge");
eq(stepState(sci, sciTeacher, previewDate(now, 6)).level, "urgent");
eq(stepState(sci, sciTeacher, previewDate(now, 8)).level, "miss");
eq(previewDate(now, 7).getTime() - now.getTime(), 7 * 24 * 60 * 60 * 1000);
eq(deadlineState(byTitle["Hackathon submission"], previewDate(now, 7)).level,
  "miss", "preview shifts whole-deadline danger too");

/* Weekly digest: human steps only, due within the window, danger order */
const digest = weeklyDigest(deadlines, now);
assert.ok(digest.includes("Pay exam fees"), "overdue human step listed"); n++;
assert.ok(digest.includes("Parent permission confirmed"), "human step due this week listed"); n++;
assert.ok(!digest.includes("Record 2–3 minute demo video"), "own steps left out"); n++;
assert.ok(digest.includes("Ask teacher to review project draft"),
  "teacher safe date exactly 7 days out is included"); n++;
assert.ok(!digest.includes("Buy chart paper and model materials"),
  "human step beyond 7-day safe window left out"); n++;
assert.ok(digest.indexOf("Pay exam fees") < digest.indexOf("Parent permission confirmed"),
  "most dangerous first"); n++;
eq(weeklyDigest([], now).includes("All clear"), true, "empty digest says all clear");
const doneOnly = [{ id: "x", title: "Done thing", date: now.toISOString(),
  steps: [{ id: "s", title: "Parent signature", owner: "parent", done: true }] }];
eq(weeklyDigest(doneOnly, now).includes("All clear"), true, "done steps not digested");

/* Backup export/import: round-trip, rejection, repair */
const backup = exportData({ deadlines, proof: seedData(now).proof }, now);
eq(JSON.parse(backup).app, "deadline-guard", "backup names the app");
const restored = parseImport(backup);
eq(restored.deadlines.length, deadlines.length, "round-trip keeps deadlines");
eq(restored.deadlines[0].title, deadlines[0].title);
eq(restored.deadlines[0].steps.length, deadlines[0].steps.length);
eq(restored.proof.length, 2, "round-trip keeps proof log");
for (const bad of ["not json", "{}", '{"app":"other","deadlines":[]}',
    '{"deadlines":[{"title":"X","date":"nope","steps":[]}]}',
    '{"deadlines":[{"title":"X","date":"2027-01-01","steps":[{}]}]}']) {
  assert.throws(() => parseImport(bad), /backup|damaged|different app|JSON/i,
    "bad backup rejected whole"); n++;
}
const repaired = parseImport(JSON.stringify({ deadlines: [
  { id: "dup", title: " A ", date: "2027-01-01", steps: [
    { id: "dup", title: "Parent signature", owner: "alien", done: 1 }] },
  { title: "B", date: "2027-01-02", steps: [] }] }));
eq(repaired.deadlines[0].title, "A", "titles trimmed");
eq(repaired.deadlines[0].steps[0].owner, "me", "unknown owner falls back to me");
eq(repaired.deadlines[0].steps[0].done, true);
assert.ok(repaired.deadlines[0].id !== repaired.deadlines[0].steps[0].id,
  "duplicate ids made unique"); n++;
eq(repaired.proof.length, 0, "missing proof defaults empty");

/* Editing a deadline: schools move dates, steps must survive */
const movable = { id: "m", title: "Science fair", date: "2027-01-10T00:00:00.000Z",
  steps: [{ id: "s1", title: "Buy chart paper", owner: "buy", done: false }] };
eq(editDeadline(movable, "  Science fair (moved)  ", "2027-01-17"), true, "valid edit accepted");
eq(movable.title, "Science fair (moved)", "title trimmed + saved");
eq(dateInputValue(movable.date), "2027-01-17", "date round-trips to the input value");
eq(movable.steps.length, 1, "steps survive the edit");
eq(editDeadline(movable, "   ", "2027-01-18"), false, "blank title rejected");
eq(editDeadline(movable, "X", "2027-02-30"), false, "impossible date rejected");
eq(editDeadline(movable, "X", "17/01/2027"), false, "wrong format rejected");
eq(movable.title, "Science fair (moved)", "rejected edits change nothing");

console.log(`PASS ${n}/${n} assertions`);
