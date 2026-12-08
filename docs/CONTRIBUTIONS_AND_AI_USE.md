# Team contributions and AI-use summary

CSE 4095 — Agentic Programming. Compiled from git history, pull requests and the
coursework evidence below. **Each member must confirm or correct their own row**
before submission (comment on the final PR). Nothing here is claimed on someone's behalf.

**Confirmation status (checked December 8, 2026):** no member has yet posted a confirmation
or correction of their row. GitHub shows no comments from teammates on PRs #27–#37 or on
the issues. Every row below therefore remains unconfirmed by its member.

## Contributions

| Member | Main areas | Evidence |
|---|---|---|
| Jiya Gorasiya | Architecture, API contracts, sessions/lobby/start with transactional PostgreSQL, secret roles and rejoin (Week 12), Phase 1 consolidation and QA; final integration (Week 13): round engine, voting, sabotage wiring, synchronized `/game` state, reconnect/reload, stale-state protection, integrated game and results UI, end-to-end tests, review/fixes of teammates' code, documentation | Commits by `jgb23002`; PRs #17, #22 and the Week 13 integration PR; [Coursework verification](MVP_VERIFICATION.md#historical-coursework-verification) |
| Priyanshi Sitlani | React/TypeScript foundation, routes, API layer and hooks; create/join lobby UI; design tokens, loading/error states, responsive QA and unit tests | Commits c287b35, f52163a, 91a25f1; PR #2 (merged), PRs #3/#4 (closed after consolidation into #17) |
| Gabriella Luciani | PostgreSQL schema/migrations and challenge seeds (Phase 1); challenge engine with shared timer and penalties, challenge screen, and their tests (Week 12) | Commits 39c2a91, 075923a, c013bc8, 69447bd, afc2e57, 65ac629 in PRs #19 and #20 (on `main` as 3849c14, b53b85a, 6ad971d, 1a2cd03, b2e90e8, 60cebd7); PR #25 |
| Michael Garcia | Backend CI workflow; FastAPI foundation and deployment notes (Phase 1); winner evaluation, durable results with timestamps, results API and sabotage validation (Week 12) | Commits ac58d0e, 04e05ad, 8e38579, 8833af6, a3e9551; PRs #1 and #18 |

**Assigned but not delivered as planned:** the Week 12 round engine, voting and round UI
(CM-12-PR-1/2/3, Priyanshi) and the sabotage UI/match summary (CM-12-MI-3, Michael) were
never pushed (noted in PR #21). To unblock the MVP, Jiya built these during final
integration and labelled them as integration work. Priyanshi and Michael are asked to
review that code on the integration PR and say how they want it credited.

Priyanshi added the phase indicator, voting and spectator UX in #24, and the
final vote display and rules tests in #26. Gabriella contributed challenge
normalization and local browser QA in #25. Her later Windows setup and results
are linked in the QA checklist. Michael's result and sabotage contributions
are recorded in #18.

**Git verification.** The commits and PRs listed for Priyanshi (Phase 1, #24, #26),
Gabriella (Week 12, #25) and Michael (backend CI, Week 12 in #18) exist under their own
names. Git does not show separately authored commits for Gabriella's Phase 1 schema,
migrations and seeds, or for Michael's Phase 1 FastAPI foundation and deployment notes.
That code entered `main` in Jiya's Phase 1 consolidation commit 0d0abb1 (PR #17). Work
shared outside Git cannot be seen here, so Gabriella and Michael should confirm or correct
these items in their rows.

## Recorded reviews and CI

Automated CI and human review are recorded separately. Passing checks do not mean a
teammate reviewed the change.

| Evidence | Who | Date | Link |
|---|---|---|---|
| Approving review of the Week 12 challenge engine (#19) | Jiya | Nov 20, 2026 | [PR #19](https://github.com/jgb23002/CodeMafia/pull/19) |
| Approving review of the Week 12 challenge screen (#20) | Jiya | Nov 20, 2026 | [PR #20](https://github.com/jgb23002/CodeMafia/pull/20) |
| Approving review of private roles and rejoin (#22) | Gabriella | Nov 24, 2026 | [PR #22](https://github.com/jgb23002/CodeMafia/pull/22) |
| Cross-browser QA results comment (CM-14-GA-2) | Gabriella | Dec 1, 2026 | [PR #25 comment](https://github.com/jgb23002/CodeMafia/pull/25#issuecomment-7326137736) |
| Week 13 cross-review of session, roles and game flow (CM-13-PR-3) | Priyanshi | Dec 2, 2026 | [PR #23 comment](https://github.com/jgb23002/CodeMafia/pull/23#issuecomment-7335407782) |

No other PR has a recorded GitHub review. PRs #33, #34, #35 and #36 were opened and merged
by Jiya. Backend, Frontend and Integration tests passed on each one, and none has a
review or comment from another member. PR #37 changed only five commit messages from
December 3 and left the code unchanged. CI passed, and GitHub marked it merged when
`main` was updated.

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

## AI use

| Where | Tool | How it was used | Human responsibility |
|---|---|---|---|
| Week 12 challenge engine, challenge screen and tests (Gabriella) | Claude (Claude Code), recorded as `Co-Authored-By` on commits 39c2a91…65ac629 | Code and test generation from the team's API contract | Gabriella reviewed, ran and submitted the work in PRs #19/#20 |
| Week 12 merges and the escape-reason fix (Jiya) | Claude (Claude Code), commits 5191907, b31f840, 96f8b33 | Conflict resolution and a small fix | Jiya reviewed and merged |
| Week 13 final integration (Jiya) | Claude Code (Claude Opus 5.5), commits 1c5b85f, 30eb604, 2b15855 and the documentation commit | Round engine, `/game` sync, voting, sabotage wiring, reconnect, stale-state protection, game/result UI, tests, review notes, docs | Jiya directed the scope, approved building the missing engine pieces, and must review the diff and run the demo |
| Post-presentation peer feedback (Jiya) | Claude Code (Claude Opus 5.5), branch `feature/post-presentation-feedback` | Room chat, whole-match voice, Skip Discussion, Skip Vote, solve notifications, leave confirmation, migration 008, tests and docs | Jiya directed the scope and must review the diff and run the hosted checks |
| Final peer feedback release ([PR #33](https://github.com/jgb23002/CodeMafia/pull/33)) | OpenAI Codex | Helped implement onboarding, practice, avatars, remembered names, challenge objectives, chat and voice recovery, migration 009, tests and release documentation | Jiya directed the scope and merged the PR. No GitHub review is recorded on the PR. |
| Unique role abilities ([PR #34](https://github.com/jgb23002/CodeMafia/pull/34)) | OpenAI Codex | Implemented role rules, persistence, timer integration, frontend panels and practice, bot behaviour, tests and deployment documentation | Jiya defined the gameplay requirements and merged the PR. No GitHub review is recorded on the PR. |
| Public and private room communication ([PR #34](https://github.com/jgb23002/CodeMafia/pull/34)) | OpenAI Codex | Extended chat and WebRTC across room screens, added moderation and bot messages, and implemented migration 011 with regression coverage | Jiya defined the communication requirements and merged the PR. No GitHub review is recorded on the PR. |
| Responsive gameplay layout ([PR #35](https://github.com/jgb23002/CodeMafia/pull/35)) | OpenAI Codex | Diagnosed layout overlap, implemented responsive gameplay and communication panels, and ran local and GitHub checks | Jiya reported the layout issues and authorized integration. |
| Final submission preparation | OpenAI Codex, then Claude Code (Claude Opus 5.5) | Repository review, documentation consolidation, README revision, removal of an unused placeholder component, and isolated verification | Jiya requested the cleanup and retained the final review and submission decision. |
| Cross-browser QA results comment on PR #25 (Gabriella) | Claude Code, per the comment's footer | Drafting the posted results summary | Gabriella ran the browser checks on her own computer and posted the results |
| Pull request descriptions | Claude Code | Several PR bodies (#17–#22) were drafted with AI | Authors checked them before merging |
| Other work (Phase 1 frontend, schema, CI, foundation) | **To be confirmed by each member** | — | Add a row if you used AI assistance |

Codex assisted with release-branch scoring, saved-seat history, cleanup, privacy
fixes, dependency updates, testing and documentation. PR #27 merged the release.
Codex also assisted in consolidating the documentation and checking existing tests
on the repository-cleanup branch. Individual coursework confirmation remains open.
Historical references identify original PRs and pre-rewrite commits. Keep private
release answers, tokens and database credentials out of prompts, commits and logs.
