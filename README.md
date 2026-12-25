# Deadline Guard

A deadline tracker for students that warns you early about the steps only a
human can do — a parent signature, fees, buying materials, asking a teacher —
before they quietly kill your submission.

**Cosmo Hacks 2026 — Middle & High School division.**
Student entrant: Harman. Theme: Tech for Student & Community Life.

## The idea

Every to-do app reminds *you*. Deadline Guard escalates the *human-gated
step*: each step is tagged with who has to do it (`me` / `parent` /
`teacher` / `money` / `buy`), and steps that depend on other people get
warned days earlier than your own steps — because other people are slow.

- **Board** — deadlines sorted by danger, not by date. Red means a human
  step is about to block you.
- **Deadline detail** — steps, owners, and a countdown per step.
  Title and date are editable in place (schools move dates; your
  steps and proof log survive the change).
- **Escalation card** — pick any open step (most dangerous first) and
  send the ready-made message ("Papa, signature needed by Thursday")
  by copy or one-tap WhatsApp. The Board also summarises how many
  deadlines will miss / are urgent, and how many open steps need
  another human.
- **Weekly digest** — one copy/WhatsApp message listing every open step
  that needs another human in the next 7 days, most dangerous first.
  Send it once a week instead of five panicked messages.
- **Proof log** — tick a step done and it is timestamped. No more
  "I thought you did it."
- **Look-ahead preview** — jump the board +3 or +7 days to see what
  turns urgent next week, without changing your saved data.
- **Backup export/import** — download all deadlines + proof log as one
  JSON file, import it on another device to restore. Import validates
  the whole file first and asks before replacing anything, so a damaged
  backup can never half-overwrite good data.
- **Auto-tagging** — type "parent signature" or "pay fees" and the step
  is tagged with its owner automatically (it tells you which word
  matched, and you can override it). Steps can be re-tagged, deleted,
  or un-done from the detail screen.

## Run it

No build, no account, no network. Open `index.html` in any browser.
Data is stored locally in your browser (`localStorage`) and the app ships
with seed deadlines so it can be demoed offline. Use "Reset demo data"
on the Board to restore the seeds.

Files: `index.html` (screens), `styles.css`, `app.js` (seed data,
escalation engine, auto-tagging, rendering), `test.js` (offline
tests — run `node test.js`).

## Build window

Built inside the Cosmo Hacks 2026 build window (opened 19 December 2026,
21:30 IST). Commit history in this repository is the record — nothing was
built before the window opened.

## AI-help disclosure

This project was built with AI help, disclosed openly as the Cosmo Hacks
rules require. Harman is the student entrant and made the project
decisions (idea pick, scope, what to build); jarvis, an AI agent, helped
write the code and documentation under his direction. AI use is declared
here and will be declared again in the Devpost submission.
