"use strict";
/* Deadline Guard — Cosmo Hacks 2026 (Middle & High School division)
   Local-first, offline, no account. Data lives in localStorage.
   Built inside the build window (opened 19 Dec 2026 21:30 IST)
   with disclosed AI help — see README.md. */

const STORE_KEY = "deadline-guard-v1";

/* Who a step depends on, and how many days before the deadline that
   person must be warned. Other people are slow, so human-gated steps
   get a longer lead than your own steps. */
const OWNERS = {
  me:      { label: "Me",            leadDays: 1 },
  parent:  { label: "Parent",        leadDays: 4 },
  teacher: { label: "Teacher",       leadDays: 5 },
  money:   { label: "Money / fees",  leadDays: 3 },
  buy:     { label: "Buy materials", leadDays: 3 },
};

const LEVELS = {
  calm:   { label: "Calm",        order: 0 },
  nudge:  { label: "Nudge",       order: 1 },
  urgent: { label: "Urgent",      order: 2 },
  miss:   { label: "This will miss", order: 3 },
};

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfDay(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}
function addDays(d, n) { return new Date(startOfDay(d).getTime() + n * DAY_MS); }
function daysBetween(from, to) {
  return Math.round((startOfDay(to) - startOfDay(from)) / DAY_MS);
}
function fmtDate(d) {
  return new Date(d).toLocaleDateString("en-GB",
    { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}
function uid() { return Math.random().toString(36).slice(2, 10); }
function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* ---- Human-step auto-tagging ----
   Guess who a step depends on from its wording, so tagging is one tap
   to confirm instead of a form to fill. Order matters: "pay for chart
   paper" is money before buy; "teacher signature" is teacher before
   parent. Returns { owner, matched } — matched is the keyword that
   fired, shown to the user so the guess is never silent. */
const OWNER_HINTS = [
  ["teacher", ["teacher", "ma'am", "maam", "principal", "class teacher",
               "mentor", "review by", "approval from school"]],
  ["parent",  ["signature", "sign ", "consent", "parent", "papa", "mummy",
               "mom", "dad", "guardian", "permission slip", "permission form"]],
  ["money",   ["fee", "fees", "pay ", "payment", "rupees", "₹", "deposit",
               "contribution", "ticket money"]],
  ["buy",     ["buy", "purchase", "materials", "chart paper", "stationery",
               "printout", "printing", "model kit", "batteries"]],
];
function suggestOwner(text) {
  const t = " " + String(text || "").toLowerCase().trim() + " ";
  for (const [owner, words] of OWNER_HINTS) {
    for (const w of words) {
      if (t.includes(w)) return { owner, matched: w.trim() };
    }
  }
  return { owner: "me", matched: null };
}

/* ---- Seed data (relative dates, so the demo works on any day) ---- */
function seedData(now = new Date()) {
  const mk = (title, inDays, steps) => ({
    id: uid(), title, date: addDays(now, inDays).toISOString(),
    steps: steps.map(([t, owner, done]) => ({ id: uid(), title: t, owner, done: !!done })),
  });
  return {
    deadlines: [
      mk("Hackathon submission", 6, [
        ["Parent permission confirmed", "parent", false],
        ["Record 2–3 minute demo video", "me", false],
        ["Submit entry form", "me", false],
      ]),
      mk("Science fair entry", 12, [
        ["Buy chart paper and model materials", "buy", false],
        ["Ask teacher to review project draft", "teacher", false],
        ["Build the model", "me", false],
      ]),
      mk("Exam form + fees", 3, [
        ["Pay exam fees", "money", false],
        ["Parent signature on exam form", "parent", false],
        ["Fill the form", "me", true],
      ]),
      mk("School trip consent", 9, [
        ["Parent signature on consent slip", "parent", true],
        ["Pay trip contribution", "money", false],
      ]),
    ],
    proof: [
      { id: uid(), text: "Fill the form — Exam form + fees", by: "Me",
        at: addDays(now, -1).toISOString() },
      { id: uid(), text: "Parent signature on consent slip — School trip consent",
        by: "Parent", at: addDays(now, -2).toISOString() },
    ],
  };
}

/* ---- Escalation engine ---- */
/* A step's effective due date = deadline minus the owner's lead days.
   Danger is measured against that date, not the deadline itself. */
function stepState(deadline, step, now = new Date()) {
  const lead = (OWNERS[step.owner] || OWNERS.me).leadDays;
  const effectiveDue = addDays(deadline.date, -lead);
  const daysLeft = daysBetween(now, effectiveDue);
  let level = "calm";
  if (!step.done) {
    if (daysLeft < 0) level = "miss";
    else if (daysLeft <= 1) level = "urgent";
    else if (daysLeft <= 3) level = "nudge";
  }
  return { effectiveDue, daysLeft, level, lead };
}

function deadlineState(deadline, now = new Date()) {
  const open = deadline.steps.filter((s) => !s.done);
  if (open.length === 0) return { level: "calm", worst: null, openCount: 0 };
  let worst = null;
  for (const step of open) {
    const st = stepState(deadline, step, now);
    if (!worst || st.daysLeft < worst.state.daysLeft) worst = { step, state: st };
  }
  return { level: worst.state.level, worst, openCount: open.length };
}

/* Every open step across all deadlines, most dangerous first.
   The escalation card defaults to the top of this list, but any
   step can be picked — sometimes the second-most-dangerous step
   is the one whose human is actually reachable today. */
function openStepsByDanger(deadlines, now = new Date()) {
  const rows = [];
  for (const deadline of deadlines) {
    for (const step of deadline.steps) {
      if (!step.done) rows.push({ deadline, step, state: stepState(deadline, step, now) });
    }
  }
  return rows.sort((a, b) => a.state.daysLeft - b.state.daysLeft);
}

/* Board summary: how many deadlines sit at each danger level,
   and how many open steps depend on someone other than you. */
function summaryCounts(deadlines, now = new Date()) {
  const counts = { miss: 0, urgent: 0, nudge: 0, calm: 0, humanOpen: 0, open: 0 };
  for (const deadline of deadlines) {
    counts[deadlineState(deadline, now).level] += 1;
    for (const step of deadline.steps) {
      if (!step.done) {
        counts.open += 1;
        if (step.owner !== "me") counts.humanOpen += 1;
      }
    }
  }
  return counts;
}

/* ---- Look-ahead preview ----
   "What will be urgent next week?" Preview the whole app as of a
   future date without touching stored data: every screen reads
   appNow() instead of the real clock, so danger levels, sorting and
   escalation messages all shift together. Proof-log timestamps stay
   real — previewing never rewrites history. */
function previewDate(now, offsetDays) {
  return new Date(new Date(now).getTime() + offsetDays * DAY_MS);
}

function escalationMessage(deadline, step, now = new Date()) {
  const st = stepState(deadline, step, now);
  const when = fmtDate(st.effectiveDue);
  const by = st.daysLeft < 0 ? `by ${when} (already overdue)`
    : st.daysLeft === 0 ? "today"
    : st.daysLeft === 1 ? `by tomorrow (${when})`
    : `by ${when}`;
  const openers = {
    parent: "Papa/Mummy, I need your help with one step",
    teacher: "Ma'am/Sir, I need your help with one step",
    money: "I need the payment sorted for one step",
    buy: "I need to buy materials for one step",
    me: "Note to self — do this step",
  };
  return `${openers[step.owner] || openers.me}: "${step.title}" for ` +
    `"${deadline.title}" (deadline ${fmtDate(deadline.date)}). ` +
    `It has to be done ${by}, because steps that need another person ` +
    `can't be left to the last day. Thank you!`;
}

/* ---- Weekly digest ----
   One message, once a week, instead of five panicked ones: every open
   step that needs another human and whose safe date is overdue or
   falls within the next `withinDays`, most dangerous first. Own steps
   are left out on purpose — this is the message you send your family,
   not your own to-do list. */
function weeklyDigest(deadlines, now = new Date(), withinDays = 7) {
  const rows = openStepsByDanger(deadlines, now)
    .filter((r) => r.step.owner !== "me" && r.state.daysLeft <= withinDays);
  if (!rows.length) {
    return "Weekly Deadline Guard digest: nothing needs another human " +
      `in the next ${withinDays} days. All clear!`;
  }
  const lines = rows.map((r, i) => {
    const when = r.state.daysLeft < 0
      ? `safe date was ${fmtDate(r.state.effectiveDue)} (overdue)`
      : r.state.daysLeft === 0 ? "safe date is today"
      : `safe by ${fmtDate(r.state.effectiveDue)}`;
    return `${i + 1}. [${(OWNERS[r.step.owner] || OWNERS.me).label}] ` +
      `"${r.step.title}" for "${r.deadline.title}" — ${when} ` +
      `(deadline ${fmtDate(r.deadline.date)}).`;
  });
  return `Weekly Deadline Guard digest — ${rows.length} step` +
    `${rows.length === 1 ? "" : "s"} need another human in the next ` +
    `${withinDays} days:\n` + lines.join("\n") +
    "\nThank you — doing these early is what stops a deadline being missed.";
}

/* ---- Backup export / import ----
   Local-first data dies with the browser profile unless it can leave.
   Export is a versioned JSON file; import validates every field and
   rejects the whole file on any problem, so a bad backup can never
   half-overwrite good data. Unknown owners fall back to "me" (the
   shortest lead) rather than failing the restore. */
function exportData(data, now = new Date()) {
  return JSON.stringify({
    app: "deadline-guard", version: 1, exportedAt: now.toISOString(),
    deadlines: data.deadlines, proof: data.proof || [],
  }, null, 2);
}

function parseImport(text) {
  let p;
  try { p = JSON.parse(text); } catch (e) {
    throw new Error("That file is not valid JSON — pick a Deadline Guard backup (.json).");
  }
  if (!p || typeof p !== "object" || !Array.isArray(p.deadlines)) {
    throw new Error("That file has no deadlines list — pick a Deadline Guard backup.");
  }
  if (p.app !== undefined && p.app !== "deadline-guard") {
    throw new Error("That backup belongs to a different app.");
  }
  const seen = new Set();
  const freshId = (id) => {
    let v = typeof id === "string" && id ? id : uid();
    while (seen.has(v)) v = uid();
    seen.add(v);
    return v;
  };
  const deadlines = p.deadlines.map((d, i) => {
    if (!d || typeof d.title !== "string" || !d.title.trim() ||
        !Array.isArray(d.steps) || isNaN(new Date(d.date))) {
      throw new Error(`Deadline ${i + 1} in that backup is damaged — nothing was imported.`);
    }
    return {
      id: freshId(d.id), title: d.title.trim(),
      date: new Date(d.date).toISOString(),
      steps: d.steps.map((s, j) => {
        if (!s || typeof s.title !== "string" || !s.title.trim()) {
          throw new Error(`Step ${j + 1} of "${d.title.trim()}" is damaged — nothing was imported.`);
        }
        return { id: freshId(s.id), title: s.title.trim(),
          owner: OWNERS[s.owner] ? s.owner : "me", done: !!s.done };
      }),
    };
  });
  const proof = (Array.isArray(p.proof) ? p.proof : [])
    .filter((x) => x && typeof x.text === "string" && !isNaN(new Date(x.at)))
    .map((x) => ({ id: freshId(x.id), text: x.text,
      by: typeof x.by === "string" ? x.by : "Me",
      at: new Date(x.at).toISOString() }));
  return { deadlines, proof };
}

/* ---- Editing a deadline ----
   Schools move dates. Fixing a title/date must not mean deleting the
   deadline and losing its steps. Pure + validated: a blank title or an
   impossible date (30 Feb) changes nothing and returns false. */
function dateInputValue(d) {
  const x = new Date(d);
  const pad = (v) => String(v).padStart(2, "0");
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
}
function editDeadline(deadline, title, dateStr) {
  const clean = String(title || "").trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ""));
  if (!deadline || !clean || !m) return false;
  const when = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (when.getFullYear() !== Number(m[1]) ||
      when.getMonth() !== Number(m[2]) - 1 ||
      when.getDate() !== Number(m[3])) return false;
  deadline.title = clean;
  deadline.date = when.toISOString();
  return true;
}

/* ---- State ---- */
let state = null;
let selectedId = null;
let escalationKey = null; // "deadlineId:stepId" picked on the escalation card
let previewOffsetDays = 0; // look-ahead preview; 0 = real today
function appNow() { return previewDate(new Date(), previewOffsetDays); }
if (typeof document !== "undefined") {
  state = load();
  selectedId = state.deadlines.length ? state.deadlines[0].id : null;
}

function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) { const p = JSON.parse(raw); if (p && p.deadlines) return p; }
  } catch (e) { /* corrupted storage -> reseed */ }
  const seeded = seedData();
  try { localStorage.setItem(STORE_KEY, JSON.stringify(seeded)); } catch (e) {}
  return seeded;
}
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {}
}

/* ---- Rendering ---- */
const $ = (sel) => document.querySelector(sel);

function levelPill(level) {
  return `<span class="pill pill-${level}">${LEVELS[level].label}</span>`;
}
function ownerPill(owner) {
  return `<span class="pill pill-owner">${esc((OWNERS[owner] || OWNERS.me).label)}</span>`;
}
function countdownText(daysLeft) {
  if (daysLeft < 0) return `${-daysLeft} day${daysLeft === -1 ? "" : "s"} past the safe date`;
  if (daysLeft === 0) return "safe date is today";
  if (daysLeft === 1) return "safe date is tomorrow";
  return `${daysLeft} days to the safe date`;
}

function renderPreview() {
  const el = $("#preview-status");
  if (!el) return;
  el.textContent = previewOffsetDays === 0
    ? `Showing today, ${fmtDate(new Date())}.`
    : `Previewing as of ${fmtDate(appNow())} (${previewOffsetDays} days ahead) — ` +
      `danger levels are shifted, your saved data is not.`;
  document.querySelectorAll("[data-preview]").forEach((b) =>
    b.classList.toggle("active", Number(b.dataset.preview) === previewOffsetDays));
}

function renderBoard() {
  const now = appNow();
  const c = summaryCounts(state.deadlines, now);
  const chip = (level, n, text) =>
    `<span class="chip chip-${level}"><strong>${n}</strong> ${text}</span>`;
  $("#board-summary").innerHTML =
    chip("miss", c.miss, "will miss") +
    chip("urgent", c.urgent, "urgent") +
    chip("nudge", c.nudge, "nudge") +
    chip("calm", c.calm, "calm") +
    `<span class="chip chip-human"><strong>${c.humanOpen}</strong> of ${c.open} open steps need another human</span>`;
  const sorted = [...state.deadlines]
    .map((d) => ({ d, s: deadlineState(d, now) }))
    .sort((a, b) => {
      const aw = a.s.worst ? a.s.worst.state.daysLeft : Infinity;
      const bw = b.s.worst ? b.s.worst.state.daysLeft : Infinity;
      return aw - bw;
    });
  $("#board-list").innerHTML = sorted.length ? sorted.map(({ d, s }) => `
    <button class="card level-${s.level}" data-open="${d.id}">
      <h3>${esc(d.title)}${levelPill(s.level)}</h3>
      <div class="meta">Deadline ${fmtDate(d.date)} · ${s.openCount} open step${s.openCount === 1 ? "" : "s"}</div>
      ${s.worst ? `<div class="meta">Most dangerous: ${esc(s.worst.step.title)}
        ${ownerPill(s.worst.step.owner)} — ${countdownText(s.worst.state.daysLeft)}
        (safe by ${fmtDate(s.worst.state.effectiveDue)})</div>`
        : `<div class="meta">All steps done. 🎉</div>`}
    </button>`).join("")
    : `<p class="empty">No deadlines yet — add your first one below.</p>`;
  document.querySelectorAll("[data-open]").forEach((el) =>
    el.addEventListener("click", () => { selectedId = el.dataset.open; show("detail"); }));
}

function selectedDeadline() {
  return state.deadlines.find((d) => d.id === selectedId) || state.deadlines[0] || null;
}

function renderDetail() {
  const d = selectedDeadline();
  if (!d) { $("#detail-body").innerHTML = `<p class="empty">No deadline selected.</p>`; return; }
  selectedId = d.id;
  const now = appNow();
  const s = deadlineState(d, now);
  $("#detail-body").innerHTML = `
    <div class="row between">
      <h3>${esc(d.title)}${levelPill(s.level)}</h3>
      <button class="ghost danger" id="delete-deadline">Delete deadline</button>
    </div>
    <p class="hint">Deadline ${fmtDate(d.date)} (${daysBetween(now, d.date)} days away).
       Each step shows its own safe date: deadline minus the owner's lead time.</p>
    <div class="row edit-deadline">
      <label>Title <input id="edit-title" value="${esc(d.title)}"></label>
      <label>Date <input id="edit-date" type="date" value="${dateInputValue(d.date)}"></label>
      <button class="ghost" id="save-deadline">Save changes</button>
      <span class="hint" id="edit-status"></span>
    </div>
    ${d.steps.map((step) => {
      const st = stepState(d, step, now);
      return `<div class="step ${step.done ? "done" : ""}">
        <div>
          <div class="step-title">${esc(step.title)} ${ownerPill(step.owner)}
            ${step.done ? "" : levelPill(st.level)}</div>
          <div class="meta">${step.done ? "Done — see proof log"
            : `Safe by ${fmtDate(st.effectiveDue)} (${countdownText(st.daysLeft)}; ` +
              `${st.lead}-day lead for ${(OWNERS[step.owner] || OWNERS.me).label.toLowerCase()} steps)`}</div>
        </div>
        <div class="step-actions">
          ${step.done
            ? `<button class="ghost" data-undo="${step.id}">Undo</button>`
            : `<label class="retag">Owner
                 <select data-owner="${step.id}">
                   ${Object.entries(OWNERS).map(([k, v]) =>
                     `<option value="${k}"${k === step.owner ? " selected" : ""}>${v.label}</option>`).join("")}
                 </select>
               </label>
               <button class="primary" data-done="${step.id}">Mark done</button>`}
          <button class="ghost danger" data-del-step="${step.id}" aria-label="Delete step">Delete</button>
        </div>
      </div>`;
    }).join("")}`;
  document.querySelectorAll("[data-done]").forEach((el) =>
    el.addEventListener("click", () => markDone(d.id, el.dataset.done)));
  document.querySelectorAll("[data-undo]").forEach((el) =>
    el.addEventListener("click", () => undoDone(d.id, el.dataset.undo)));
  document.querySelectorAll("[data-owner]").forEach((el) =>
    el.addEventListener("change", () => retagStep(d.id, el.dataset.owner, el.value)));
  document.querySelectorAll("[data-del-step]").forEach((el) =>
    el.addEventListener("click", () => deleteStep(d.id, el.dataset.delStep)));
  const delBtn = $("#delete-deadline");
  if (delBtn) delBtn.addEventListener("click", () => deleteDeadline(d.id));
  const saveBtn = $("#save-deadline");
  if (saveBtn) saveBtn.addEventListener("click", () => {
    if (editDeadline(d, $("#edit-title").value, $("#edit-date").value)) {
      save(); renderAll();
    } else {
      $("#edit-status").textContent =
        " Give it a title and a real date — nothing was changed.";
    }
  });
}

function renderEscalation() {
  const now = appNow();
  const rows = openStepsByDanger(state.deadlines, now);
  if (!rows.length) {
    $("#escalation-body").innerHTML =
      `<p class="empty">Nothing to escalate — every step is done. 🎉</p>`;
    return;
  }
  const keyOf = (r) => `${r.deadline.id}:${r.step.id}`;
  const picked = rows.find((r) => keyOf(r) === escalationKey) || rows[0];
  escalationKey = keyOf(picked);
  const { deadline: d, step, state: st } = picked;
  const msg = escalationMessage(d, step, now);
  const waLink = "https://wa.me/?text=" + encodeURIComponent(msg);
  $("#escalation-body").innerHTML = `
    <label class="picker">Which step?
      <select id="escalation-pick">
        ${rows.map((r) => `<option value="${keyOf(r)}" ${keyOf(r) === escalationKey ? "selected" : ""}>
          ${LEVELS[r.state.level].label} — ${esc(r.step.title)} (${esc(r.deadline.title)})</option>`).join("")}
      </select>
    </label>
    <div class="step">
      <div>
        <div class="step-title">${esc(step.title)} ${ownerPill(step.owner)}
          ${levelPill(st.level)}</div>
        <div class="meta">For "${esc(d.title)}" · deadline ${fmtDate(d.date)} ·
          safe by ${fmtDate(st.effectiveDue)} (${countdownText(st.daysLeft)})</div>
      </div>
    </div>
    <div class="message" id="escalation-message">${esc(msg)}</div>
    <div class="actions">
      <button class="primary" id="copy-message">Copy message</button>
      <a class="primary link-btn" href="${waLink}" target="_blank" rel="noopener">Send on WhatsApp</a>
      <span class="hint" id="copy-status"></span>
    </div>`;
  $("#escalation-pick").addEventListener("change", (e) => {
    escalationKey = e.target.value;
    renderEscalation();
  });
  $("#copy-message").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(msg);
      $("#copy-status").textContent = " Copied — paste it wherever.";
    } catch (e) {
      $("#copy-status").textContent = " Copy blocked by the browser — select the text above instead.";
    }
  });
}

function renderDigest() {
  const el = $("#digest-body");
  if (!el) return;
  const msg = weeklyDigest(state.deadlines, appNow());
  const waLink = "https://wa.me/?text=" + encodeURIComponent(msg);
  el.innerHTML = `
    <div class="message" id="digest-message">${esc(msg)}</div>
    <div class="actions">
      <button class="primary" id="copy-digest">Copy weekly digest</button>
      <a class="primary link-btn" href="${waLink}" target="_blank" rel="noopener">Send digest on WhatsApp</a>
      <span class="hint" id="copy-digest-status"></span>
    </div>`;
  $("#copy-digest").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(msg);
      $("#copy-digest-status").textContent = " Copied — paste it wherever.";
    } catch (e) {
      $("#copy-digest-status").textContent = " Copy blocked by the browser — select the text above instead.";
    }
  });
}

function renderProof() {
  const entries = [...state.proof].sort((a, b) => new Date(b.at) - new Date(a.at));
  $("#proof-list").innerHTML = entries.length ? entries.map((p) => `
    <div class="proof-entry">
      <div>✅ ${esc(p.text)}</div>
      <div class="meta">Done by ${esc(p.by)} · ${new Date(p.at).toLocaleString("en-GB")}</div>
    </div>`).join("")
    : `<p class="empty">Nothing logged yet. Mark a step done and it will be timestamped here.</p>`;
}

function renderAll() { renderPreview(); renderBoard(); renderDetail(); renderEscalation(); renderDigest(); renderProof(); }

function markDone(deadlineId, stepId) {
  const d = state.deadlines.find((x) => x.id === deadlineId);
  const step = d && d.steps.find((x) => x.id === stepId);
  if (!step || step.done) return;
  step.done = true;
  state.proof.push({
    id: uid(), text: `${step.title} — ${d.title}`,
    by: (OWNERS[step.owner] || OWNERS.me).label, at: new Date().toISOString(),
  });
  save(); renderAll();
}

function undoDone(deadlineId, stepId) {
  const d = state.deadlines.find((x) => x.id === deadlineId);
  const step = d && d.steps.find((x) => x.id === stepId);
  if (!step || !step.done) return;
  step.done = false;
  /* Remove the most recent matching proof entry, keep older history. */
  const text = `${step.title} — ${d.title}`;
  for (let i = state.proof.length - 1; i >= 0; i--) {
    if (state.proof[i].text === text) { state.proof.splice(i, 1); break; }
  }
  save(); renderAll();
}

function retagStep(deadlineId, stepId, owner) {
  const d = state.deadlines.find((x) => x.id === deadlineId);
  const step = d && d.steps.find((x) => x.id === stepId);
  if (!step || !OWNERS[owner]) return;
  step.owner = owner;
  save(); renderAll();
}

function deleteStep(deadlineId, stepId) {
  const d = state.deadlines.find((x) => x.id === deadlineId);
  if (!d) return;
  d.steps = d.steps.filter((s) => s.id !== stepId);
  save(); renderAll();
}

function deleteDeadline(deadlineId) {
  state.deadlines = state.deadlines.filter((x) => x.id !== deadlineId);
  selectedId = state.deadlines.length ? state.deadlines[0].id : null;
  save();
  const boardTab = document.querySelector('[data-screen="board"]');
  if (boardTab) boardTab.click(); else renderAll();
}

if (typeof document !== "undefined") {
/* ---- Navigation + forms ---- */
function show(name) {
  document.querySelectorAll(".tab").forEach((t) =>
    t.classList.toggle("active", t.dataset.screen === name));
  document.querySelectorAll(".screen").forEach((s) =>
    s.classList.toggle("active", s.id === `screen-${name}`));
  renderAll();
}
document.querySelectorAll(".tab").forEach((t) =>
  t.addEventListener("click", () => show(t.dataset.screen)));

$("#add-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const title = $("#add-title").value.trim();
  const date = $("#add-date").value;
  const stepTitle = $("#add-step").value.trim();
  if (!title || !date || !stepTitle) return;
  const d = {
    id: uid(), title, date: new Date(date + "T00:00:00").toISOString(),
    steps: [{ id: uid(), title: stepTitle, owner: $("#add-owner").value, done: false }],
  };
  state.deadlines.push(d);
  selectedId = d.id;
  save(); e.target.reset(); show("detail");
});

$("#add-step-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const d = selectedDeadline();
  const title = $("#step-title").value.trim();
  if (!d || !title) return;
  d.steps.push({ id: uid(), title, owner: $("#step-owner").value, done: false });
  save(); e.target.reset(); renderAll();
});

/* Auto-tag: as the user types a step, guess its owner and say why.
   Stops guessing the moment the user picks an owner themselves. */
function wireAutoTag(inputSel, selectSel, hintSel) {
  const input = $(inputSel), select = $(selectSel), hint = $(hintSel);
  if (!input || !select) return;
  let manual = false;
  select.addEventListener("change", () => { manual = true; });
  input.addEventListener("input", () => {
    if (manual) return;
    const guess = suggestOwner(input.value);
    select.value = guess.owner;
    if (hint) {
      hint.textContent = guess.matched
        ? `Auto-tagged ${OWNERS[guess.owner].label} (matched "${guess.matched}") — change it if wrong.`
        : input.value.trim() ? "Auto-tagged Me — change it if someone else has to do this step." : "";
    }
  });
  input.form && input.form.addEventListener("reset", () => {
    manual = false; if (hint) hint.textContent = "";
  });
}
wireAutoTag("#add-step", "#add-owner", "#add-owner-hint");
wireAutoTag("#step-title", "#step-owner", "#step-owner-hint");

document.querySelectorAll("[data-preview]").forEach((b) =>
  b.addEventListener("click", () => {
    previewOffsetDays = Number(b.dataset.preview) || 0;
    renderAll();
  }));

/* Backup: export downloads a JSON file; import validates first, asks
   before replacing, and leaves current data untouched on any error. */
$("#export-backup").addEventListener("click", () => {
  const blob = new Blob([exportData(state)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `deadline-guard-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  $("#backup-status").textContent =
    ` Exported ${state.deadlines.length} deadlines — keep that file somewhere safe.`;
});
$("#import-backup").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = ""; // allow re-picking the same file after a fix
  if (!file) return;
  try {
    const restored = parseImport(await file.text());
    if (!confirm(`Replace your current ${state.deadlines.length} deadlines ` +
        `with the ${restored.deadlines.length} in this backup?`)) {
      $("#backup-status").textContent = " Import cancelled — nothing changed.";
      return;
    }
    state = restored;
    previewOffsetDays = 0;
    escalationKey = null;
    selectedId = state.deadlines.length ? state.deadlines[0].id : null;
    save(); renderAll();
    $("#backup-status").textContent =
      ` Imported ${state.deadlines.length} deadlines and ${state.proof.length} proof entries.`;
  } catch (err) {
    $("#backup-status").textContent = " " + err.message;
  }
});

$("#reset-demo").addEventListener("click", () => {
  previewOffsetDays = 0;
  state = seedData();
  selectedId = state.deadlines[0].id;
  save(); renderAll();
});

renderAll();

}

/* Exported for the offline smoke test (node); harmless in the browser. */
if (typeof module !== "undefined" && module.exports) {
  module.exports = { OWNERS, LEVELS, seedData, stepState, deadlineState,
    escalationMessage, suggestOwner, openStepsByDanger, summaryCounts, previewDate,
    weeklyDigest, exportData, parseImport, editDeadline, dateInputValue };
}
