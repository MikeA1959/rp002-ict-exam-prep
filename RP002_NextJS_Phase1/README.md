# RP002_ICT_Exam_Prep — Phase 1 (Next.js / Vercel)

This build supports **multiple certifications** — CISSP and Claude Certified Architect –
Foundations — through a shared onboarding, quiz and results engine, per the decisions
recorded in `RP002_POC_to_Production_Plan.docx`. Claude Architect's Exam Simulation is
now **scenario-based with mixed item types**, matching the real exam's format rather than
a flat question pool.

## What's in this build

- `app/components/ExamApp.jsx` — the full interactive app (certification selector,
  onboarding, quiz, results). Pool tracking, round setup, question selection, and all
  on-screen copy are driven by the selected certification's profile rather than
  hard-coded. Now handles two structurally different exam formats side by side:
  - **CISSP** (`examType: 'adaptive'`) — a flat, difficulty-mixed pool with a simplified
    ability-tracking question-selection approximation, same as before.
  - **Claude Architect** (`examType: 'linear'`, `scenarioBased: true`) — Exam Simulation
    now randomly draws a fixed number of scenarios per sitting (4 of the 6 real exam
    scenarios) and restricts question selection to those scenarios' pools, mirroring the
    real exam's scenario-based structure. Questions also mix single-answer multiple
    choice with multiple-response ("select N") items, both now fully supported with
    checkbox selection, an explicit submit step, and set-based scoring.
  Practice mode is unchanged for both certifications — a flat, difficulty-filtered pool
  with instant feedback — since scenario framing and exam pacing are specifically an
  Exam Simulation concern.
- `data/examProfiles.js` — exam-profile data model. CISSP unchanged. Claude Architect's
  profile now also specifies `scenarioBased`, `scenarioCount` (6), `scenariosPerSitting`
  (4), and `itemTypes` (`['single', 'multiple']`), driving the new exam-simulation logic
  and on-screen copy.
- `data/certifications/claude_architect.js` — **rewritten**: 60 questions reorganised
  into **6 scenario groups of 10 questions each**, matching the real exam's 6 fixed
  scenarios (Customer Support Resolution Agent, Code Generation with Claude Code,
  Multi-Agent Research System, Developer Productivity Tooling, Claude Code for CI/CD,
  Structured Data Extraction). Each scenario has an original, paraphrased title/summary
  (not copied from the exam guide's wording) and its own `CLAUDE_ARCHITECT_SCENARIOS`
  export. 10 of the 60 questions (about 1 in 6) are multiple-response ("select 2") items;
  the rest are single-answer, matching the real exam's own description of mixed item
  formats. Every question now carries a `scenarioId` linking it back to its scenario.
- `data/certifications/cissp.js` — unchanged, 150 questions across all 8 domains.
- `data/questions.js` — aggregator, now also exports `SCENARIOS_BY_CERT` /
  `getScenariosForCert(certId)` so the app can look up a certification's scenario list
  (currently only populated for Claude Architect; CISSP has none, being non-scenario).
- `lib/adaptive.js` — unchanged: `selectNextQuestion` (CISSP's adaptive approximation)
  and `selectRandomQuestion` (Claude Architect's fixed-form draw, now scoped to whichever
  4 scenarios were chosen for the current sitting rather than the whole bank).
- `lib/examBudget.js` — unchanged.

## How Claude Architect's scenario-based simulation works now

1. On Start (or Continue), the app randomly picks 4 of the 6 scenarios for that sitting,
   the same way the real exam is described as drawing "4 scenarios... picked at random
   from the full set of 6."
2. The candidate question pool for that sitting is restricted to just those 4 scenarios'
   questions (up to 40 currently, since the bank holds 10 questions per scenario).
3. Each question shows which scenario it belongs to, plus a "Select N" badge for
   multiple-response items.
4. The exam-info box on the onboarding screen discloses the current content-depth gap
   plainly: the bank supports up to 40 questions per sitting today; the real exam is a
   fixed 60. This is the same honest disclosure pattern used throughout this build for
   CISSP's content depth (e.g. the "77/113 questions" conversations) — no artificial
   padding, just a clear statement of where the bank stands.
5. Practice mode is untouched: still a flat, difficulty-filtered pool across all 6
   scenarios, with instant feedback, for concept drilling rather than exam rehearsal.

## What's *not* done yet

- **Claude Architect content depth.** 10 questions per scenario supports up to a
  40-question sitting; the real exam is a fixed 60 (roughly 15 per scenario). Growing
  each scenario toward ~15 questions is the next content task — same approach as before:
  original content cross-checked against the public exam guide, no dedicated human
  subject-matter expert reviewer.
- **CISSP content volume.** Still at 150 of the longer-term 300+ target.
- **Multiple-response ratio.** The real exam's guide states items specify how many
  responses to select but doesn't publish an exact single-vs-multiple-response ratio;
  this build uses roughly 1-in-6 multiple-response items as a reasonable estimate,
  disclosed as such rather than presented as an official figure.
- **Real build/install verification.** This sandbox's npm registry access is blocked by
  policy, so `next`/`react`/`react-dom` could not actually be installed or built here.
  Every changed file was syntax-checked with the TypeScript compiler in permissive JS/JSX
  mode (zero errors), and the scenario-draw logic, multi-response scoring, and
  cert-scoped pool tracking were verified with standalone Node simulations (scenario
  randomness and pool sizing across five trials, structural checks across the full
  60-question bank, exact-set-match scoring for multiple-response items, and confirming
  CISSP's flow is completely untouched). You should still run
  `npm install && npm run build` yourself before deploying.

## Local development

```bash
npm install
npm run dev
```

Then open http://localhost:3000.

## Deploying to Vercel

The Vercel connector currently available to me is read-only (it can list and inspect
projects/deployments, but can't trigger a deploy), so this last step is on you:

1. Push this project to a GitHub repo (or your existing RP001_Comprehension-style setup).
2. In the Vercel dashboard, import the repo — Vercel auto-detects Next.js, no config
   needed.
3. Once deployed, I can use the Vercel connector to check deployment status if you'd
   like a hand monitoring it.

## Next steps

See `RP002_POC_to_Production_Plan.docx` for the full roadmap. Immediate next actions for
Phase 1: grow each Claude Architect scenario toward ~15 questions (90 total) to hit the
real exam's full 60-question sitting length; keep the CISSP bank growing toward 300+;
then move on to Phase 2's certification order (Security+ → CISM → CEH → CISA → CCSP).
