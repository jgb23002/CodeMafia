# Team contributions and AI-use summary

CSE 4095 — Agentic Programming. This record draws on Git history, pull requests
and teammate reports.

**Contribution confirmations.** Gabriella updated her own record in commit
`35db917`, merged in [PR #41](https://github.com/jgb23002/CodeMafia/pull/41) on
December 9, 2026. The December 8 check recorded no individual confirmations
before that update. Confirming a contribution row is a team convention. Teammates’
own descriptions are also in PRs #1, #2, #18, #19, #20, #24, #25 and #26.

## Original four-week plan

The team planned the project in the *CodeMafia Equal Workload – Four-Week Project
Tracker*, a shared spreadsheet kept outside the repository. It defines 48 tasks over
Weeks 11–14: 12 tasks and 32 effort points for each member, 128 points in total. It also
sets 12 MVP acceptance criteria, weekly integration gates and the review policy described
under [reviews](#recorded-reviews-and-ci). The tracker's status columns were never
updated, so completion is verified from Git and pull requests instead.

| Member | Planned responsibilities (task IDs) | Delivered, by Git evidence |
|---|---|---|
| Jiya | Rules and contracts, sessions, GitHub setup (CM-11-JI); secret roles, role UI and tests (CM-12-JI); integration, reconnect and cross-review of Michael (CM-13-JI); release, demo and documentation (CM-14-JI) | All planned areas, in PRs #17, #22, #23, #27, #28 and #36 |
| Priyanshi | Frontend foundation, lobby UI and UI tests (CM-11-PR); round engine, voting and round UI (CM-12-PR); round integration, rules tests and cross-review of Jiya (CM-13-PR); UX polish, regression and demo (CM-14-PR) | Week 11 in PR #2; round and voting UI with rules tests in #24; final-vote display and 4→3→2 tests in #26; cross-review comment on #23. She reported in #24 that she built her own engine, which the team replaced with Jiya's. |
| Gabriella | Schema and migrations, challenge seeds and data tests (CM-11-GA); challenge engine, UI and tests (CM-12-GA); challenge integration, edge-case tests and cross-review of Priyanshi (CM-13-GA); challenge polish, QA and demo walkthrough (CM-14-GA) | Week 12 in PRs #19 and #20. Week 14 challenge polish, answer-rule change, local cross-browser QA and demo walkthrough in #25, which reached `main` through `c6a6bba` with Gabriella as co-author. She reported completing the Week 11 schema, seed and data test tasks on December 2, 2026 in commit `29874a8` of her standalone project, after the due date was moved earlier with less than 48 hours’ notice. [Standalone project and tests](https://github.com/gel22008/Agentics_Final_Proj_Redo) · [Challenge follow-up PR #41](https://github.com/jgb23002/CodeMafia/pull/41) |
| Michael | FastAPI foundation, CI and environments, deployment path (CM-11-MI); sabotage engine, results and sabotage UI (CM-12-MI); sabotage integration, full-match E2E and cross-review of Gabriella (CM-13-MI); production deployment, reliability and DEPLOYMENT.md (CM-14-MI) | Backend CI in PR #1. Winner evaluation, result timestamps, results API and sabotage validation in #18. Git shows no commits from him for the Week 13–14 tasks. |

The planned MVP acceptance criteria were met by the integrated release, as recorded in
the [MVP verification](MVP_VERIFICATION.md). The criteria covered joining, secret roles,
the phase loop, voting, elimination, challenges, sabotage, winning, persistence,
deployment and documentation.

## Contributions

| Member | Main areas | Evidence |
|---|---|---|
| Jiya Gorasiya | Architecture, API contracts, sessions/lobby/start with transactional PostgreSQL, secret roles and rejoin (Week 12), Phase 1 consolidation and QA; final integration (Week 13): round engine, voting, sabotage wiring, synchronized `/game` state, reconnect/reload, stale-state protection, integrated game and results UI, end-to-end tests, review/fixes of teammates' code, documentation | Commits by `jgb23002`; PRs #17, #22 and the Week 13 integration PR; [Coursework verification](MVP_VERIFICATION.md#historical-coursework-verification) |
| Priyanshi Sitlani | React/TypeScript foundation, routes, API layer and hooks; create/join lobby UI; design tokens, loading/error states, responsive QA and unit tests | Commits c287b35, f52163a, 91a25f1; PR #2 (merged), PRs #3/#4 (closed after consolidation into #17) |
| Gabriella Luciani | PostgreSQL schema/migrations and challenge seeds (Phase 1); challenge engine with shared timer and penalties, challenge screen, and their tests (Week 12) | Commits 39c2a91, 075923a, c013bc8, 69447bd, afc2e57, 65ac629 in PRs #19 and #20 (on `main` as 3849c14, b53b85a, 6ad971d, 1a2cd03, b2e90e8, 60cebd7); PR #25 |
| Michael Garcia | Backend CI workflow; FastAPI foundation and deployment notes (Phase 1); winner evaluation, durable results with timestamps, results API and sabotage validation (Week 12) | Commits ac58d0e, 04e05ad, 8e38579, 8833af6, a3e9551; PRs #1 and #18 |

**Reassigned or completed by another member:**
- The Week 12 round engine and voting rules (CM-12-PR-1/2) and the sabotage UI and match
  summary (CM-12-MI-3) were not pushed by Week 12 (noted in PR #21). Jiya built them during
  integration in PR #23. Priyanshi later explained in #24 that her own engine was built
  locally and replaced. Her rules work became tests against the kept engine.
- Michael's Week 13–14 tasks (CM-13-MI, CM-14-MI) have no commits from him. Jiya
  committed the production deployment documentation and upgrade commands (PRs #27, #29,
  #30, #32), and the Render and Neon configuration itself sits outside Git.

Priyanshi added the phase indicator, voting and spectator UX in #24, and the
final vote display and rules tests in #26. See Gabriella’s [Windows QA evidence](QA_CHECKLIST.md#historical-windows-browser-results).

**Git verification.** The commits and PRs listed for Priyanshi (Phase 1, #24, #26),
Gabriella (Week 12, #25) and Michael (backend CI, Week 12 in #18) exist under their own
names. Git does not show separately authored commits for Gabriella's Phase 1 schema,
migrations and seeds, or for Michael's Phase 1 FastAPI foundation and deployment notes.
That code entered `main` in Jiya's Phase 1 consolidation commit `0d0abb1` (PR #17).
Gabriella’s confirmation above identifies her separately authored Week 11 work
in her standalone repository. The consolidated CodeMafia commit provides the
integration evidence for those areas.

## Work beyond the original plan

After the MVP (PR #23, merged December 1), Jiya authored and merged the following
pull requests. See the [AI-use records](#ai-use-records) for assistance by task.

| Stage | PRs | Verified changes |
|---|---|---|
| Release hardening | [#27](https://github.com/jgb23002/CodeMafia/pull/27), [#28](https://github.com/jgb23002/CodeMafia/pull/28) | Persisted final scores and reopenable match history (migrations 004–005), challenge-clue protection and private production seeds, accessibility and routing fixes, React Router upgrade, documentation consolidation |
| Features beyond the proposal's MVP | [#29](https://github.com/jgb23002/CodeMafia/pull/29), [#30](https://github.com/jgb23002/CodeMafia/pull/30), [#31](https://github.com/jgb23002/CodeMafia/pull/31) | Public matchmaking with ready countdown (migration 006), PostgreSQL-backed bot filling (migration 007), WebRTC voice with STUN and optional TURN, audited frontend lockfile, guarded Render and Neon upgrade procedure, homepage heading fix |
| Peer-feedback improvements | [#32](https://github.com/jgb23002/CodeMafia/pull/32), [#33](https://github.com/jgb23002/CodeMafia/pull/33) | Room text chat, match-long voice, Skip Discussion, Skip Vote, solve notifications, leave confirmation (migration 008); tutorial and offline practice, avatars and remembered names (migration 009), voice recovery, round objectives. See the [peer feedback record](PEER_FEEDBACK_IMPLEMENTATION.md). |
| Optional features from the proposal | [#34](https://github.com/jgb23002/CodeMafia/pull/34) | Detective investigation, Hacker sabotage recovery and Civilian time extension with a private ability panel (migration 010); chat and voice in every room screen with moderation (migration 011) |
| Final usability and submission | [#35](https://github.com/jgb23002/CodeMafia/pull/35), [#36](https://github.com/jgb23002/CodeMafia/pull/36), [#38](https://github.com/jgb23002/CodeMafia/pull/38) | Responsive gameplay and communication layout, repository cleanup, README and screenshots, final verification, academic evidence records |

The proposal kept the MVP to shared non-Mafia abilities and external discussion. It
listed special character abilities and real-time chat as optional features.

Gabriella’s follow-up added numeric and multiple-choice formats, an optional development
deck and the proposed shared-tries setting. It uses the existing schema and defaults
to three tries per player per challenge.
[PR #41](https://github.com/jgb23002/CodeMafia/pull/41) · [Verification](MVP_VERIFICATION.md#challenge-formats-follow-up)

Jiya then integrated Gabriella's ten challenges into the game as the selectable Data Lab
deck: migration 012 stores decks side by side, private-room hosts choose a deck, and her
content and formats are unchanged apart from new IDs (DL01–DL10). The challenge content,
answer formats and card design remain Gabriella's work.
[Expanded challenge integration](../DATABASE.md#challenge-decks)

## Recorded reviews and CI

The tracker's merge policy asked for one approval from a member other than the author,
passing CI before merge, and no self-approval by Jiya. Week 13 paired the cross-reviews:
Jiya reviews Michael, Priyanshi reviews Jiya, Gabriella reviews Priyanshi, and Michael
reviews Gabriella. The syllabus encourages code review but does not require an approval
on every PR. Branch protection on `main` currently requires zero approvals.

| Week 13 pairing | Recorded outcome |
|---|---|
| Jiya → Michael (CM-13-JI-3) | No formal review. Jiya resolved conflicts and fixed the escape reason on #18 before merging it ([comment](https://github.com/jgb23002/CodeMafia/pull/18#issuecomment-7050891489)). |
| Priyanshi → Jiya (CM-13-PR-3) | Review comment with findings on #23. Not a formal approval. |
| Gabriella → Priyanshi (CM-13-GA-3) | Review of #24 and #26 ([comment](https://github.com/jgb23002/CodeMafia/pull/26#issuecomment-7530092771), Dec 8, 2026), linked from #24 |
| Michael → Gabriella (CM-13-MI-3) | Not recorded |

| Evidence | Who | Date | Link |
|---|---|---|---|
| Approving review of the Week 12 challenge engine (#19) | Jiya | Nov 20, 2026 | [PR #19](https://github.com/jgb23002/CodeMafia/pull/19) |
| Approving review of the Week 12 challenge screen (#20) | Jiya | Nov 20, 2026 | [PR #20](https://github.com/jgb23002/CodeMafia/pull/20) |
| Approving review of private roles and rejoin (#22) | Gabriella | Nov 24, 2026 | [PR #22](https://github.com/jgb23002/CodeMafia/pull/22) |
| Cross-browser QA results comment (CM-14-GA-2) | Gabriella | Dec 1, 2026 | [PR #25 comment](https://github.com/jgb23002/CodeMafia/pull/25#issuecomment-7326137736) |
| Week 13 cross-review of session, roles and game flow (CM-13-PR-3) | Priyanshi | Dec 2, 2026 | [PR #23 comment](https://github.com/jgb23002/CodeMafia/pull/23#issuecomment-7335407782) |

Jiya merged the coursework PRs from #17 through #41 as integration lead. Her own
PRs #23 and #27–#38 have no independent approval recorded, an exception to the team’s
review policy. Backend, Frontend and Integration tests passed on PRs #33–#38.
GitHub marked PR #37 merged when `main` was updated. The change was limited to
removing Claude Code co-author lines from five PR #32 commit messages. The AI
assistance is documented in the [AI-use records](#ai-use-records).

## Week 11 foundation issue register

The team filed twelve coursework issues and assigned them to the original owners.
Phase 1 was consolidated on `jiya` with authorship preserved and merged in
[PR #17](https://github.com/jgb23002/CodeMafia/pull/17). The gates below
record the original acceptance criteria.

| Issue | Original owner / assignee | Implementation evidence | Original acceptance gate |
|---|---|---|---|
| [#5 — Architecture and shared API contracts](https://github.com/jgb23002/CodeMafia/issues/5) | Jiya Gorasiya / @jgb23002 | SPECIFICATION.md, API.md, game decisions in docs/DECISIONS.md | All four people must approve rules |
| [#6 — Session endpoints and transaction guarantees](https://github.com/jgb23002/CodeMafia/issues/6) | Jiya Gorasiya / @jgb23002 | Mounted create/join/lobby/start, real PostgreSQL adapter and session tests | Independent PR review |
| [#7 — GitHub leadership and QA setup](https://github.com/jgb23002/CodeMafia/issues/7) | Jiya Gorasiya / @jgb23002 | README setup, templates, GitHub issues, CI and branch protection | 12 assigned issues and main protection verified |
| [#8 — Frontend foundation](https://github.com/jgb23002/CodeMafia/issues/8) | Priyanshi Sitlani / @pr1yanshii | React/TypeScript, common layout, routes and hooks | Independent PR review |
| [#9 — Create and join lobby UI](https://github.com/jgb23002/CodeMafia/issues/9) | Priyanshi Sitlani / @pr1yanshii | Live/mock adapters, capacity, create/join/start and error/waiting states | Independent PR review |
| [#10 — Responsive frontend QA and unit tests](https://github.com/jgb23002/CodeMafia/issues/10) | Priyanshi Sitlani / @pr1yanshii | Responsive tokens/components, loading/errors, 94 unit tests | Independent PR review |
| [#11 — PostgreSQL schema and migrations](https://github.com/jgb23002/CodeMafia/issues/11) | Gabriella Luciani / @gel22008 | DATABASE.md, versioned SQL migrations, FKs/uniqueness/lifecycle checks | Independent schema review |
| [#12 — Ten deterministic challenge seeds](https://github.com/jgb23002/CodeMafia/issues/12) | Gabriella Luciani / @gel22008 | Ten deterministic coding/escape questions, private keys, repeatable seed command | Content review |
| [#13 — Database tests and persistent match records](https://github.com/jgb23002/CodeMafia/issues/13) | Gabriella Luciani / @gel22008 | Real PostgreSQL migrations/seeds/constraints/concurrency/persistence tests | Independent PR review |
| [#14 — FastAPI backend foundation](https://github.com/jgb23002/CodeMafia/issues/14) | Michael Garcia / @MEG22019 | App factory, env config, DB connection, SQL health and shared errors | Independent PR review |
| [#15 — Frontend and backend CI with environments](https://github.com/jgb23002/CodeMafia/issues/15) | Michael Garcia / @MEG22019 | Backend/frontend/integration workflows, pinned backend and npm lockfile, env examples | All three workflows passed on implementation commit 0d0abb1 |
| [#16 — Verified deployment path and blockers](https://github.com/jgb23002/CodeMafia/issues/16) | Michael Garcia / @MEG22019 | Verified local path, deployment checklist and explicit public-host blockers | No public preview claimed |

## AI-assisted development

### Course expectations

The CSE 4095 syllabus encourages AI use for planning, code and test generation,
debugging, documentation and review. Students remain responsible for:
- understanding the problem;
- evaluating and testing generated work;
- correcting errors;
- understanding the major architectural decisions;
- protecting credentials;
- explaining the submitted work.

AI output is to be treated as a proposal to evaluate. The syllabus does not prescribe a
disclosure format. This section is the team's own record.

### Tools

- **ChatGPT.** The team proposal listed it for brainstorming and planning. Jiya reports
  using it. Its conversations are not stored with the project.
- **OpenAI Codex** (VS Code agent). Session records tie it to PRs #27–#31 and #33–#35 and
  to the start of the final cleanup.
- **Claude Code.** `Co-Authored-By` lines on commits and session records tie it to:
  - Gabriella's Week 12 work;
  - Jiya's Week 12–13 integration;
  - PR #32;
  - the final submission PRs #36–#39.

AI coding agents generated and modified a substantial portion of the code, tests and
documentation in Jiya's pull requests from PR #23 onward. Jiya directed that work. She:
- defined the requirements and constraints for each task;
- directed the implementation;
- evaluated the application's behavior and identified defects;
- gave iterative feedback;
- evaluated the verification results;
- coordinated integration with teammates' work;
- made the release decisions.

Verification combined several methods:
- application walkthroughs across browsers;
- targeted inspection of the code behind specific defects and changes;
- automated and regression testing;
- dependency security audits;
- production health checks.

It did not include a manual line-by-line review of every generated change.

### Development cycle

1. **Objectives and acceptance criteria.** The proposal, [specification](../SPECIFICATION.md),
   [API contract](../API.md) and the tracker's 12 MVP criteria set the targets. After the
   presentation, Jiya chose which of the 34 peer evaluations to act on in PRs #32–#33.
2. **Analysis and planning.** Agents worked from the specification, API, database and
   deployment documents and proposed an approach before larger changes. Those documents
   were updated in the same PRs, so they stayed accurate context for later sessions.
3. **Implementation within constraints.** Tasks stated fixed limits:
   - the server owns roles, answers, votes and winners;
   - no answer keys reach the client;
   - migrations are additive and guarded;
   - private challenge content and credentials stay out of Git;
   - production Render and Neon are left unchanged unless separately authorized.
4. **Evaluation.** Jiya played the game in several browsers, often reported defects with
   screenshots, and compared the results with the requirements. For example, she reported
   the overlapping gameplay and communication panels that led to #35.
5. **Automated verification.** Changes were checked with the backend, frontend and browser
   suites. Branch protection required the three GitHub checks to pass before merge (see
   below).
6. **Iteration.** Failures and feedback went back to the agent as targeted tasks. Examples:
   - voice changed from Discussion-only to match-long after peer feedback (#32);
   - the gameplay layout was reworked after visual review (#35);
   - an intermittent layout test was diagnosed as a measurement race and fixed in the
     test, not the product (#36).
7. **Integration and release.** Jiya merged each PR and chose when to apply production
   migrations. She kept Render auto-deploy off during upgrades (#30).

This cycle follows the course's *Think → Specify → Build → Verify → Deploy → Reflect*
workflow. Specifications served as agent context, and human judgment decided what was
correct enough to ship.

### Verification evidence

The [final release verification](MVP_VERIFICATION.md#final-submission-release) recorded
748 automated tests passing: 483 backend, 249 frontend and 16 Playwright. It also
recorded:
- type checking, Ruff linting and formatting;
- the production build with its answer-leak check;
- migrations 001–011, including rollback and upgrade;
- `pip-audit` and `npm audit` with no known vulnerabilities;
- documentation links, GitHub CI and live production health.

These checks were the main evidence that AI-generated changes were correct and fitted
together. They are not a substitute for a teammate's code review. Real microphones and
voice across separate networks were not covered.

### AI-use records

| Where | Tool | How it was used | Human responsibility |
|---|---|---|---|
| Week 12 challenge engine, challenge screen and tests (Gabriella) | Claude (Claude Code), recorded as `Co-Authored-By` on commits 39c2a91…65ac629 | Code and test generation from the team's API contract | Gabriella reviewed, ran and submitted the work in PRs #19/#20 |
| Week 12 merges and the escape-reason fix (Jiya) | Claude (Claude Code), commits 5191907, b31f840, 96f8b33 | Conflict resolution and a small fix | Jiya reviewed and merged |
| Week 13 final integration (Jiya, [PR #23](https://github.com/jgb23002/CodeMafia/pull/23)) | Claude Code (Claude Opus 5.5), commits 1c5b85f, 30eb604, 2b15855 and the documentation commit | Round engine, `/game` sync, voting, sabotage wiring, reconnect, stale-state protection, game/result UI, tests, review notes, docs | Jiya directed the scope, approved building the missing engine pieces and merged #23. Priyanshi's cross-review found two bugs, which she fixed in #26. |
| Release hardening and cleanup ([#27](https://github.com/jgb23002/CodeMafia/pull/27), [#28](https://github.com/jgb23002/CodeMafia/pull/28)) | OpenAI Codex, Dec 1–2 session records | Scoring and saved history, clue protection and private production seeds, accessibility, dependency update, documentation consolidation, tests | Jiya set the release requirements and merged after CI |
| Public matchmaking and voice ([#29](https://github.com/jgb23002/CodeMafia/pull/29)) | OpenAI Codex, Dec 3 session record on the PR branch | Matchmaking and countdown, migration 006, WebRTC voice, tests, upgrade documentation | Jiya defined the online modes and coordinated the Render upgrade |
| Bots, voice configuration and production tooling ([#30](https://github.com/jgb23002/CodeMafia/pull/30)); homepage heading fix ([#31](https://github.com/jgb23002/CodeMafia/pull/31)) | OpenAI Codex, Dec 3 session record | Bot filling (migration 007), STUN and Turnix voice setup, guarded production upgrade, audited lockfile, heading regression fix | Jiya set the release scope, kept auto-deploy off during the upgrade, and merged after CI |
| Post-presentation peer feedback (Jiya, [PR #32](https://github.com/jgb23002/CodeMafia/pull/32)) | Claude Code (Claude Opus 5.5) | Room chat, whole-match voice, Skip Discussion, Skip Vote, solve notifications, leave confirmation, migration 008, tests and docs | Jiya chose the feedback items and merged. PR #37 later removed the co-author lines from five of these commit messages on `main`. The original commits remain in PR #32. |
| Final peer feedback release ([PR #33](https://github.com/jgb23002/CodeMafia/pull/33)) | OpenAI Codex | Helped implement onboarding, practice, avatars, remembered names, challenge objectives, chat and voice recovery, migration 009, tests and release documentation | Jiya directed the scope and merged the PR. No GitHub review is recorded on the PR. |
| Unique role abilities ([PR #34](https://github.com/jgb23002/CodeMafia/pull/34)) | OpenAI Codex | Implemented role rules, persistence, timer integration, frontend panels and practice, bot behaviour, tests and deployment documentation | Jiya defined the gameplay requirements and merged the PR. No GitHub review is recorded on the PR. |
| Public and private room communication ([PR #34](https://github.com/jgb23002/CodeMafia/pull/34)) | OpenAI Codex | Extended chat and WebRTC across room screens, added moderation and bot messages, and implemented migration 011 with regression coverage | Jiya defined the communication requirements and merged the PR. No GitHub review is recorded on the PR. |
| Responsive gameplay layout ([PR #35](https://github.com/jgb23002/CodeMafia/pull/35)) | OpenAI Codex | Diagnosed layout overlap, implemented responsive gameplay and communication panels, and ran local and GitHub checks | Jiya reported the layout issues and authorized integration. |
| Final submission preparation (#36–#39) | OpenAI Codex, then Claude Code (Claude Opus 5.5) | Repository review and cleanup, README and screenshots, browser and security verification, layout-test fix, contribution and evidence records, and this disclosure | Jiya requested each step, set the restrictions and approved each merge |
| Data Lab deck integration (Jiya, [PR #43](https://github.com/jgb23002/CodeMafia/pull/43)) | Claude Code (Claude Opus 5.5) | Migration 012 and deck selection, integration of Gabriella's challenges as the Data Lab deck, challenge-card fixes, tests and docs | Jiya requested the integration, set the production restrictions and approved the merge. The challenge content and formats are Gabriella's work from PR #41. |
| Cross-browser QA results comment on PR #25 (Gabriella) | Claude Code, per the comment's footer | Drafting the posted results summary | Gabriella ran the browser checks on her own computer and posted the results |
| Challenge formats and contribution confirmation (Gabriella, [PR #41](https://github.com/jgb23002/CodeMafia/pull/41)) | Claude Opus 5.5, recorded as co-author on `d3d1e1f`, `c119f37` and `35db917` | Challenge and API contract update, test and contribution record edits | Gabriella authored the PR, supplied the local verification results and updated her own contribution record |
| Final documentation simplification | OpenAI Codex | Consolidated technical documentation and coursework evidence, checked references and prepared the documentation pull request | Jiya specified the scope, evidence to preserve and merge conditions |
| Pull request descriptions | Claude Code | Several PR bodies (#17–#22) were drafted with AI | Authors checked them before merging |
| Other work (Phase 1 frontend, schema, CI, foundation) | **To be confirmed by each member** | — | Add a row if you used AI assistance |

Historical references identify original PRs and pre-rewrite commits. Private release
answers, tokens and database credentials are kept out of prompts, commits and logs.
