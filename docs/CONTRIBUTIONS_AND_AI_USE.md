# Team contributions and AI-assisted development

CSE 4095 - Agentic Programming

This document summarizes the original project responsibilities, individual contributions, additional development, collaborative workflow, and responsible use of AI throughout the development of CodeMafia. Contributions are documented based on Git history, development records, and team members' reports.

## Individual team contributions

The original project plan divided responsibilities among the four team members across
architecture, frontend development, backend development, database management, challenge
implementation, testing and deployment. The plan is the *CodeMafia Equal Workload –
Four-Week Project Tracker*, a shared spreadsheet kept outside the repository: 48 tasks
over Weeks 11–14, with 12 tasks and 32 effort points for each member. Its status columns
were never updated, so actual contributions are verified from Git and pull requests.

As development progressed, responsibilities changed because of integration requirements,
technical dependencies, peer feedback and additional feature development. The table below
separates the originally assigned responsibilities from actual contributions and from
additional work.

| Team member | Original assigned responsibilities | Actual contributions | Additional contributions |
|---|---|---|---|
| **Jiya Gorasiya** | Define MVP rules, architecture, API contracts and the game state machine; implement session creation, joining, host-only start, secret role assignment and role privacy; manage GitHub workflows, multiplayer integration, reconnection, authorization testing, final release, documentation and demonstration coordination. | Defined the project architecture and gameplay specification; implemented room creation, joining, player management, secret role assignment, role privacy, lobby-to-game transitions, reconnection and synchronized gameplay; managed GitHub branches, pull requests, team integration, security, release preparation and final documentation. | Developed the final synchronized round engine, voting and elimination logic, Mafia sabotage interface and match summary screen; implemented persistent scoring and match history, public matchmaking, automatic bot filling, text and voice communication, unique role abilities, the tutorial and offline practice mode, challenge deck integration, peer-feedback improvements, responsive layouts, dependency security updates, production database migrations, Render and Neon deployment, final automated testing, hosted verification, repository organization and academic submission preparation. |
| **Priyanshi Sitlani** | Establish the React and TypeScript frontend; develop the create/join lobby, responsive layouts, round engine, voting and elimination logic, phase indicators, discussion interface, frontend integration, regression testing, accessibility improvements and gameplay demonstration. | Developed the React and TypeScript frontend foundation, routing, common layouts, create/join lobby, responsive design components, gameplay phase tracker, voting confirmation, spectator view, and tests for voting, majority rules, elimination and round behavior. | Developed an alternative round engine locally, then contributed rule-verification tests against the final integrated engine. Contributed to frontend integration, gameplay navigation and regression testing. |
| **Gabriella Luciani** | Design the PostgreSQL schema and migrations; prepare and seed challenges; implement challenge validation, challenge interfaces, shared timers, penalties, progress tracking, persistence, edge-case testing, cross-browser QA and the challenge demonstration. | Contributed the initial database schema, migrations and seed data; developed the challenge engine, server-side answer validation, challenge interface, shared timers, wrong-answer penalties and challenge progress tracking; contributed challenge testing, Windows testing, cross-browser QA and challenge demonstration evidence. | Authored the additional Data Lab challenge deck, developed numerical and multiple-choice challenge formats, proposed the optional shared-tries setting, and expanded challenge presentation and validation |
| **Michael Garcia** | Establish the FastAPI backend, database connectivity, CI workflows and environment configuration; implement Mafia sabotage, win detection, scoring, match results, the sabotage interface, end-to-end testing, production deployment, reliability verification and deployment documentation. | Contributed the initial FastAPI backend foundation, database connectivity and deployment notes; configured backend continuous integration; implemented win-condition detection, match completion timestamps, the authenticated results API, Mafia sabotage validation, and server-side sabotage restrictions and usage limits. | 

The integrated release met the planned MVP acceptance criteria, as recorded in the
[MVP verification](MVP_VERIFICATION.md).

### Contribution Evidence

Individual contributions are supported by Git commit history, feature branches, pull requests, testing records, and team members' reports. Where contributions were consolidated during integration, attribution is based on the available development records rather than commit authorship alone.

## Additional and Reassigned Development Responsibilities

The original MVP focused on private multiplayer rooms, secret roles, synchronized
gameplay, coding and escape challenges, sabotage, voting and game results. The proposal
listed special character abilities and real-time chat as optional features.

After the core application was integrated, Jiya directed and
completed substantial additional development to improve functionality, accessibility,
reliability, security and production readiness.

| Development area | Additional contributions | Contributor |
|---|---|---|
| **Game engine and integration** | Developed the final synchronized round engine, voting rules, elimination logic, Mafia sabotage interface and match summary screen. | Jiya Gorasiya | 
| **Scoring and persistence** | Implemented persistent final scores, reopenable match history, saved player credentials and match-result recovery. | Jiya Gorasiya | 
| **Public matchmaking** | Developed public matchmaking, automatic room selection, player readiness, start countdowns and PostgreSQL-backed automatic bot filling. | Jiya Gorasiya | 
| **Text and voice communication** | Integrated WebRTC voice communication with STUN and optional TURN support, room-wide text chat, match-long voice communication, mute and deafen controls, voice recovery, moderation and reporting. | Jiya Gorasiya | 
| **Unique role abilities** | Implemented Detective investigation, Hacker sabotage recovery, Civilian time extension and private role-ability controls. | Jiya Gorasiya |
| **Peer feedback implementation** | Added Skip Discussion, Skip Vote, challenge-solver notifications, leave-game confirmation, improved communication controls and gameplay usability enhancements. See the [peer feedback record](PEER_FEEDBACK_IMPLEMENTATION.md). | Jiya Gorasiya | 
| **Tutorial and onboarding** | Developed an interactive tutorial, offline practice mode, player avatars, remembered display names and round-specific objectives. | Jiya Gorasiya | 
| **Challenge content expansion** | Authored the additional Data Lab challenges and introduced numerical and multiple-choice challenge formats. | Gabriella Luciani | 
| **Challenge deck integration** | Integrated the Classic and Data Lab decks, implemented private-room deck selection, preserved the original challenge content, updated database support (migration 012) and resolved challenge-interface usability issues. | Jiya Gorasiya | 
| **Responsive design and accessibility** | Improved desktop and mobile gameplay layouts, communication panels, navigation, accessibility and interface responsiveness. | Jiya Gorasiya |
| **Security and reliability** | Improved challenge-clue protection, private production challenge handling, dependency security, authorization, synchronization and deployment safeguards. | Jiya Gorasiya | 
| **Production deployment** | Managed frontend and backend hosting on Render, PostgreSQL hosting on Neon, guarded production database migrations, deployment configuration and production health verification. | Jiya Gorasiya | 
| **Final testing and verification** | Coordinated automated testing, integration testing, regression testing, browser testing, hosted multiplayer verification and final release validation. | Jiya Gorasiya | 
| **Documentation and submission** | Consolidated technical documentation, updated the README, prepared application screenshots, documented peer feedback, finalized contribution and AI-use records, organized the repository and coordinated final submission preparation. | Jiya Gorasiya | 

## Contribution attribution and integration

The original task assignments represent the planned distribution of responsibilities, not
a claim that every assigned task was completed by its original owner.

During development, Jiya took on additional integration responsibilities, including the
final round engine, voting and elimination logic, sabotage interface, match summary,
production deployment and final release verification. The Week 12 round engine, voting
rules, sabotage interface and match summary had not been pushed by the end of Week 12
(noted in PR #21), so Jiya built them during integration in PR #23.

Priyanshi's independently developed round engine was not retained in the final
integrated application. She explained in PR #24 that it was built locally. Her
contributions to round and voting behavior are represented by the frontend functionality
and the rule-verification tests incorporated into the final implementation.

Michael's Week 13–14 tasks (sabotage integration, full-match end-to-end testing,
production deployment and `DEPLOYMENT.md`) have no commits from him. Jiya committed the
production deployment documentation and upgrade procedure (PRs #27, #29, #30 and #32).
The Render and Neon configuration itself sits outside Git.

Gabriella's initial database foundation and Michael's initial backend foundation were
incorporated in Jiya's Phase 1 consolidation commit `0d0abb1` (PR #17). They are credited
according to the team development record, although Git does not show them as separately
authored commits. Gabriella's separately authored Week 11 work is in her standalone
project. She reported completing it on December 2, 2026, after the due date
was moved earlier with less than 48 hours' notice.

Jiya coordinated the integration of individual contributions into the final application.
Additional development was completed through a human-directed, AI-assisted workflow,
described in [AI-assisted development](#ai-assisted-development).


## Development Workflow, Code Reviews and Continuous Integration

The team followed a collaborative development workflow using GitHub Issues, feature branches, and pull requests. Each member worked on their assigned responsibilities, while Jiya led the integration process, resolved conflicts, combined individual contributions, and managed merges into the main branch.

Code reviews and constructive feedback were provided during development by Jiya, Priyanshi, and Gabriella. These reviews helped identify bugs, improve functionality, and verify compatibility between different components. Although independent peer reviews were part of the original development plan, they were not consistently completed for every pull request.

Continuous integration was maintained throughout development using GitHub Actions. Backend, Frontend, and Integration checks were required to pass before merging changes into the main branch. This helped maintain code quality, identify regression issues, and ensure application stability.

AI-assisted development was incorporated throughout the project, with its usage and human oversight documented in the AI-Assisted Development section.

## AI-Assisted Development

Throughout the development of CodeMafia, we incorporated AI tools such as ChatGPT, OpenAI Codex, and Claude Code to support our software development process. These tools helped us brainstorm ideas, understand the existing codebase, break down assigned tasks, explore implementation approaches, troubleshoot errors, and assist with writing and testing frontend and backend code.

AI was particularly useful in developing game logic, integrating different components, improving the user interface, resolving database and deployment issues, generating test cases, and maintaining technical documentation. We also used AI to explore alternative solutions, identify potential edge cases, and refine features based on peer feedback.

Our development process was iterative and human-directed. We established project requirements, defined gameplay rules, selected implementation approaches, and provided specific instructions and feedback to coding agents. AI agents generated and modified substantial portions of the code, tests, and documentation, while we evaluated the resulting functionality, identified issues, and guided further improvements.

We verified the application through functional testing, targeted code inspection, automated tests, integration testing, browser testing, and production verification rather than relying solely on AI-generated outputs. Although verification did not involve a manual line-by-line review of every generated change, we focused on understanding the system architecture, validating application behavior, and addressing identified issues.

Documented AI usage primarily reflects Jiya's and Gabriella's development activities, while the individual AI usage of the other team members was not independently confirmed.

Overall, AI served as a collaborative development tool that helped us improve productivity, overcome technical challenges, and implement features beyond our original MVP. This experience demonstrated the importance of combining AI-assisted development with human decision-making, critical thinking, continuous testing, and responsible software engineering practices.