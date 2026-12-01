# QA issue log (CM-14-GA-2)

One row per problem found during the [QA checklist](QA_CHECKLIST.md). Newest first.
Severity: **Blocker** (stops the challenge phase, leaks an answer key, or desyncs browsers),
**Major** (wrong behavior with a workaround), **Minor** (cosmetic).

| # | Date | Browser / width | Checklist item | What happened | Severity | Cause | Fix (commit/PR) | Re-checked |
|---|---|---|---|---|---|---|---|---|
| 5 | 2026-12-01 | Chromium, 360 px | B12 | The new "−15 s" notice made the page 7 px wider than a phone screen for about a second | Minor | Its pulse animation scaled the notice up | Fade-only animation (`penalty-flash` in `components.css`); re-measured: 0 px overflow during and after | [x] Chromium (harness) |
| 4 | 2026-12-01 | All browsers | B2, B12 | PR #24's `components.css` has an unclosed `.rejoin__buttons {` (line 631, commit 831dd4c), so every rule after it (button hover feedback, `.button--xl`, the challenge notice styles) is ignored or nested by the browser | Major | Missing `}` | Added the `}`; brace balance back to 0; notice computed style now red with a tinted background. **Tell Priyanshi** (it's in her PR) | [x] Chromium (harness) |
| 3 | 2026-12-01 | All (build check) | B13 / A | **Confirmed:** the team's current website build contains all ten answers (the browser mock is bundled even with the mock flag off or unset), so anyone can read them in DevTools | Blocker | `api/index.ts` read the flag through a variable, and an unset flag was never a constant, so the build couldn't drop the mock | Read `import.meta.env.VITE_USE_MOCK_API` directly, and default the flag to `'false'` in `vite.config.ts`. esbuild stand-in: answers present before, absent after (flag false and unset), present with the mock on (control). `scripts/check-no-answers.mjs` repeats this on the real Vite build after every `npm run build` | [x] esbuild stand-in · [x] Vite (CI, Dec 1: "OK, no answers") |
| 2 | 2026-12-01 | All (team feedback) | B4 | `hello` was rejected for `HELLO`, and `12.0` for `12` (case-sensitive exact match) | Major | Original candidate rule compared text exactly | `backend/app/challenges/matching.py` + mock `canonicalAnswer`; tests in `test_answer_matching.py` | [ ] after CI |
| 1 | 2026-12-01 | All (code review) | B3 | Only the player who answered wrong was told about the 15 s penalty; teammates just saw the timer jump | Minor | Penalty text lived on the answering card only | Team-wide "−15 s" notice when the shared deadline drops (`ChallengePage.tsx`) | [ ] after CI |
