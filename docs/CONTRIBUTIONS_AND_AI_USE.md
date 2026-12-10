# Team contributions and AI-assisted development

CSE 4095 — Agentic Programming. This record draws on Git history, pull requests
and teammates' own reports. Gabriella updated her own contribution record in commit
`35db917` ([PR #41](https://github.com/jgb23002/CodeMafia/pull/41), December 9, 2026).
Teammates' own descriptions of their work are also in PRs #1, #2, #18, #19, #20, #24,
#25 and #26.

## Original four-week plan

The team planned the project in the *CodeMafia Equal Workload – Four-Week Project
Tracker*, a shared spreadsheet kept outside the repository. It defines 48 tasks over
Weeks 11–14: 12 tasks and 32 effort points for each member, 128 points in total. It also
sets MVP acceptance criteria, weekly integration gates and a review policy (see
[workflow](#workflow-reviews-and-ci)). The tracker's status columns were never updated,
so completion is verified from Git and pull requests instead.

| Member | Planned responsibilities (task IDs) | Delivered, by Git evidence |
|---|---|---|
| Jiya | Rules and contracts, sessions, GitHub setup (CM-11-JI); secret roles, role UI and tests (CM-12-JI); integration, reconnect and cross-review of Michael (CM-13-JI); release, demo and documentation (CM-14-JI) | All planned areas, in PRs #17, #22, #23, #27, #28 and #36 |
| Priyanshi | Frontend foundation, lobby UI and UI tests (CM-11-PR); round engine, voting and round UI (CM-12-PR); round integration, rules tests and cross-review of Jiya (CM-13-PR); UX polish, regression and demo (CM-14-PR) | Week 11 in PR #2; round and voting UI with rules tests in #24; final-vote display and 4→3→2 tests in #26; cross-review comment on #23. She reported in #24 that she built her own engine, which the team replaced with Jiya's. |
| Gabriella | Schema and migrations, challenge seeds and data tests (CM-11-GA); challenge engine, UI and tests (CM-12-GA); challenge integration, edge-case tests and cross-review of Priyanshi (CM-13-GA); challenge polish, QA and demo walkthrough (CM-14-GA) | Week 12 in PRs #19 and #20. Week 14 challenge polish, answer-rule change, local cross-browser QA and demo walkthrough in #25, which reached `main` through `c6a6bba` with Gabriella as co-author. She reported completing the Week 11 schema, seed and data test tasks on December 2, 2026 in commit `29874a8` of her standalone project, after the due date was moved earlier with less than 48 hours' notice. [Standalone project and tests](https://github.com/gel22008/Agentics_Final_Proj_Redo) · [Challenge follow-up PR #41](https://github.com/jgb23002/CodeMafia/pull/41) |
| Michael | FastAPI foundation, CI and environments, deployment path (CM-11-MI); sabotage engine, results and sabotage UI (CM-12-MI); sabotage integration, full-match E2E and cross-review of Gabriella (CM-13-MI); production deployment, reliability and DEPLOYMENT.md (CM-14-MI) | Backend CI in PR #1. Winner evaluation, result timestamps, results API and sabotage validation in #18. Git shows no commits from him for the Week 13–14 tasks. |

The integrated release met the planned MVP acceptance criteria, as recorded in the
[MVP verification](MVP_VERIFICATION.md).

## Contributions

| Member | Main areas | Evidence |
|---|---|---|
| Jiya Gorasiya | Architecture, API contracts, sessions/lobby/start with transactional PostgreSQL, secret roles and rejoin (Week 12), Phase 1 consolidation and QA; final integration (Week 13): round engine, voting, sabotage wiring, synchronized `/game` state, reconnect/reload, stale-state protection, integrated game and results UI, end-to-end tests, fixes to teammates' code, documentation; all later releases (below) | Commits by `jgb23002`; PRs #17, #22, #23 and #27–#43; [Coursework verification](MVP_VERIFICATION.md#historical-coursework-verification) |
| Priyanshi Sitlani | React/TypeScript foundation, routes, API layer and hooks; create/join lobby UI; design tokens, loading/error states, responsive QA and unit tests; round, voting and spectator UI; rules tests | Commits c287b35, f52163a, 91a25f1; PR #2 (merged), PRs #3/#4 (closed after consolidation into #17); PRs #24 and #26 |
| Gabriella Luciani | PostgreSQL schema/migrations and challenge seeds (Phase 1); challenge engine with shared timer and penalties, challenge screen and their tests (Week 12); answer normalization and Windows cross-browser QA (Week 14); numeric and multiple-choice formats, the ten challenges now offered as the Data Lab deck and the proposed shared-tries rule (PR #41) | Commits 39c2a91, 075923a, c013bc8, 69447bd, afc2e57, 65ac629 in PRs #19 and #20 (on `main` as 3849c14, b53b85a, 6ad971d, 1a2cd03, b2e90e8, 60cebd7); PR #25; PR #41 |
| Michael Garcia | Backend CI workflow; FastAPI foundation and deployment notes (Phase 1); winner evaluation, durable results with timestamps, results API and sabotage validation (Week 12) | Commits ac58d0e, 04e05ad, 8e38579, 8833af6, a3e9551; PRs #1 and #18 |

**Reassigned or completed by another member:**
- The Week 12 round engine and voting rules (CM-12-PR-1/2) and the sabotage UI and match
  summary (CM-12-MI-3) were not pushed by Week 12 (noted in PR #21). Jiya built them during
  integration in PR #23. Priyanshi later explained in #24 that her own engine was built
  locally and replaced. Her rules work became tests against the kept engine.
- Michael's Week 13–14 tasks (CM-13-MI, CM-14-MI) have no commits from him. Jiya
  committed the production deployment documentation and upgrade commands (PRs #27, #29,
  #30, #32), and the Render and Neon configuration itself sits outside Git.

**Git verification.** The commits and PRs listed for Priyanshi, Gabriella and Michael
exist under their own names. Gabriella's Phase 1 schema, migrations and seeds and
Michael's Phase 1 FastAPI foundation and deployment notes entered `main` in Jiya's
Phase 1 consolidation commit `0d0abb1` (PR #17), so Git does not show them as separately
authored commits. Gabriella's separately authored Week 11 work is in her standalone
repository, linked above.

## Work beyond the original plan

After the MVP (PR #23, merged December 1), Jiya authored and merged the following
pull requests. AI assistance for this work is described [below](#ai-assisted-development).

| Stage | PRs | Verified changes |
|---|---|---|
| Release hardening | [#27](https://github.com/jgb23002/CodeMafia/pull/27), [#28](https://github.com/jgb23002/CodeMafia/pull/28) | Persisted final scores and reopenable match history (migrations 004–005), challenge-clue protection and private production seeds, accessibility and routing fixes, React Router upgrade, documentation consolidation |
| Features beyond the proposal's MVP | [#29](https://github.com/jgb23002/CodeMafia/pull/29), [#30](https://github.com/jgb23002/CodeMafia/pull/30), [#31](https://github.com/jgb23002/CodeMafia/pull/31) | Public matchmaking with ready countdown (migration 006), PostgreSQL-backed bot filling (migration 007), WebRTC voice with STUN and optional TURN, audited frontend lockfile, guarded Render and Neon upgrade procedure, homepage heading fix |
| Peer-feedback improvements | [#32](https://github.com/jgb23002/CodeMafia/pull/32), [#33](https://github.com/jgb23002/CodeMafia/pull/33) | Room text chat, match-long voice, Skip Discussion, Skip Vote, solve notifications, leave confirmation (migration 008); tutorial and offline practice, avatars and remembered names (migration 009), voice recovery, round objectives. See the [peer feedback record](PEER_FEEDBACK_IMPLEMENTATION.md). |
| Optional features from the proposal | [#34](https://github.com/jgb23002/CodeMafia/pull/34) | Detective investigation, Hacker sabotage recovery and Civilian time extension with a private ability panel (migration 010); chat and voice in every room screen with moderation (migration 011) |
| Final usability and submission | [#35](https://github.com/jgb23002/CodeMafia/pull/35), [#36](https://github.com/jgb23002/CodeMafia/pull/36), [#38](https://github.com/jgb23002/CodeMafia/pull/38) | Responsive gameplay and communication layout, repository cleanup, README and screenshots, final verification, academic evidence records |
| Challenge deck integration | [#43](https://github.com/jgb23002/CodeMafia/pull/43) | Migration 012 stores challenge decks side by side. Private-room hosts can choose Gabriella's challenges from PR #41 as the Data Lab deck (DL01–DL10). Her content and formats are unchanged apart from the new IDs. [Challenge decks](../DATABASE.md#challenge-decks) |

The proposal kept the MVP to shared non-Mafia abilities and external discussion. It
listed special character abilities and real-time chat as optional features.

## Workflow, reviews and CI

The team filed twelve Week 11 coursework issues ([#5](https://github.com/jgb23002/CodeMafia/issues/5)–[#16](https://github.com/jgb23002/CodeMafia/issues/16))
assigned to their planned owners. Members developed on their own branches and opened pull
requests. Jiya, as integration lead, resolved conflicts, consolidated work where branches
overlapped (Phase 1 in PR #17, with authorship preserved) and merged the coursework pull
requests from #17 through #43. Merging a pull request is not the same as reviewing it.

The tracker's policy asked for one approval from another member on each pull request. In
practice, independent review happened on some pull requests, not all:
- **Approvals.** Jiya approved Gabriella's challenge engine (#19) and challenge screen
  (#20) on November 20, 2026. Gabriella approved Jiya's private roles and rejoin (#22) on
  November 24, 2026.
- **Review comments.** Priyanshi reviewed Jiya's integration on
  [#23](https://github.com/jgb23002/CodeMafia/pull/23#issuecomment-7335407782) (December 2)
  and found two bugs, which were fixed in #26. Gabriella reviewed Priyanshi's #24 and #26 on
  [#26](https://github.com/jgb23002/CodeMafia/pull/26#issuecomment-7530092771) (December 8,
  her CM-13-GA-3 cross-review). Gabriella also posted cross-browser QA results on
  [#25](https://github.com/jgb23002/CodeMafia/pull/25#issuecomment-7326137736) (December 1).
- **No independent review is recorded** for Jiya's later PRs #27–#40, #42 and #43, or for the
  Jiya→Michael and Michael→Gabriella cross-reviews. Jiya fixed and merged Michael's #18
  herself ([comment](https://github.com/jgb23002/CodeMafia/pull/18#issuecomment-7050891489)).

Continuous integration was applied consistently. Backend, Frontend and Integration
checks run on every pull request, and branch protection on `main` requires all three
to pass (it currently requires zero approvals). PR #37 only removed Claude Code
co-author lines from five PR #32 commit messages on `main`. The original commits remain in PR #32.

## AI-assisted development

The syllabus encourages AI for planning, code and test generation, debugging,
documentation and review. Students remain responsible for understanding the problem,
evaluating and testing generated work, correcting errors, understanding the architecture,
protecting credentials and explaining the submitted work. The proposal planned to use
ChatGPT and Codex and committed the team to review, understand and test AI-generated
code before integration. This section describes how that was carried out.

### Jiya's methodology

Jiya used three tools:
- **ChatGPT**, for brainstorming, planning and drafting requirements and prompts. Its
  conversations are not stored with the project.
- **OpenAI Codex** (VS Code agent), mainly for PRs #27–#31 and #33–#35 and the start of the
  final cleanup and the documentation simplification in #42.
- **Claude Code**, for the Week 12–13 integration, PR #32, the final submission PRs
  #36–#40 and PR #43.

AI coding agents generated and modified a substantial portion of the code, tests and
documentation in Jiya's pull requests from PR #23 onward. Jiya's role was to direct and
evaluate that work. Each change followed this cycle:

1. **Requirements.** The proposal, [specification](../SPECIFICATION.md),
   [API contract](../API.md), the tracker's MVP criteria and, later, the 34 peer
   evaluations set the targets. Jiya decided which feature or fix came next.
2. **Constraints.** Each task stated fixed limits:
   - the server owns roles, answers, votes and winners;
   - no answer keys reach the client;
   - migrations are additive and guarded;
   - private challenge content and credentials stay out of Git and out of prompts;
   - production Render and Neon are left unchanged unless separately authorized.
3. **Implementation direction.** Agents worked from the specification, API, database and
   deployment documents and proposed an approach before larger changes. Those documents
   were updated in the same pull requests, so they remained accurate context.
4. **Evaluation and feedback.** Jiya played the game in several browsers, reported
   defects to the agent with screenshots, and compared behavior with the requirements.
   For example, overlapping gameplay and chat panels led to #35, and voice moved from
   Discussion-only to whole-match after peer feedback (#32).
5. **Testing and debugging.** Changes were checked with the backend, frontend and
   Playwright suites against real PostgreSQL. Failures went back to the agent as
   targeted tasks. For example, an intermittent layout test was traced to a measurement
   race and fixed in the test, not the product (#36).
6. **Security.** Dependency audits (`pip-audit`, `npm audit`), the answer-leak build check
   and privacy tests were run. Production upgrades used a guarded command that refuses to
   run against the wrong host or changed data.
7. **Release.** Jiya merged each pull request after CI passed and decided when production
   migrations were applied, with Render auto-deploy kept off during upgrades (#30).

This follows the course's *Think → Specify → Build → Verify → Deploy → Reflect* workflow.
Verification relied on application walkthroughs, targeted inspection of the code behind
specific defects, automated tests, audits and production health checks. **It did not
include a manual line-by-line review of every generated change**, and these checks are
not a substitute for a teammate's code review.

### AI use by activity

| Activity | Who | Tool and provenance | Human responsibility |
|---|---|---|---|
| Brainstorming, planning and requirements | Jiya | ChatGPT (not stored) | Chose features, rules and scope |
| Week 12 challenge engine, challenge screen and tests | Gabriella | Claude Code, `Co-Authored-By` on commits 39c2a91…65ac629 | Gabriella reviewed, ran and submitted the work in PRs #19/#20 |
| Week 12 merges and escape-reason fix | Jiya | Claude Code, commits 5191907, b31f840, 96f8b33 | Jiya checked and merged |
| Week 13 integration: round engine, `/game` sync, voting, sabotage, reconnect, game and results UI, tests ([#23](https://github.com/jgb23002/CodeMafia/pull/23)) | Jiya | Claude Code, commits 1c5b85f, 30eb604, 2b15855 | Jiya set the scope and approved building the missing engine pieces. Priyanshi's review found two bugs, fixed in #26. |
| Release hardening, matchmaking, bots, voice and guarded production upgrades (#27–#31) | Jiya | OpenAI Codex, Dec 1–3 session records | Jiya defined the requirements, coordinated the Render upgrades and merged after CI |
| Peer-feedback features: chat, voice, skips, notifications (#32); onboarding, practice, avatars, objectives (#33) | Jiya | Claude Code (#32); OpenAI Codex (#33) | Jiya chose the feedback items to act on and merged after CI |
| Role abilities, room communication and moderation (#34); responsive layout (#35) | Jiya | OpenAI Codex | Jiya defined the gameplay requirements, reported the layout defects and merged after CI |
| Final submission: cleanup, README, screenshots, verification, evidence records and documentation simplification (#36–#40, #42) | Jiya | OpenAI Codex and Claude Code | Jiya requested each step, set the restrictions and approved each merge |
| Data Lab deck integration, migration 012 and deck selection ([#43](https://github.com/jgb23002/CodeMafia/pull/43)) | Jiya | Claude Code | Jiya requested the integration, set the production restrictions and merged after CI. The challenge content is Gabriella's. |
| Cross-browser QA results comment on #25 | Gabriella | Claude Code, per the comment's footer | Gabriella ran the browser checks on her own computer and posted the results |
| Challenge formats, Data Lab content and contribution update ([#41](https://github.com/jgb23002/CodeMafia/pull/41)) | Gabriella | Claude Opus 5.5, co-author on `d3d1e1f`, `c119f37` and `35db917` | Gabriella authored the PR, supplied local verification results and updated her own record |
| Pull request descriptions (#17–#22) and documentation | Jiya | Claude Code and OpenAI Codex | Authors checked the text before merging |

Priyanshi's and Michael's individual AI use was not independently confirmed, so it is not described here.

### Verification evidence

On December 9, 2026, the current release (`0c607ec`, after PR #43) passed **797 automated
tests**: 515 backend, 265 frontend and 17 Playwright. Type checking, Ruff, the production
build with its answer-leak check, and the Backend, Frontend and Integration checks on
GitHub also passed. Details and earlier results are in the
[MVP verification](MVP_VERIFICATION.md#current-release).

Historical references identify original PRs and pre-rewrite commits. Private release
answers, tokens and database credentials are kept out of prompts, commits and logs.
