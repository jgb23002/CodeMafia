# Contributing to CodeMafia

## Branches and review

- Start a topic branch from the latest `main`. Coordinate ownership and API, schema or rule changes with the affected teammates.
- Open a focused PR into `main` and link the relevant issue. For coursework, aim to open by Thursday and coordinate independent review by Friday or the weekend. Use the issue and PR templates to record the owner, reviewer, acceptance criteria and evidence.
- All three required checks must pass: **Backend tests**, **Frontend tests**, and **Integration tests**. Record independent teammate review on GitHub. Use an ordinary merge commit when available to preserve attribution.
- Preserve existing team branches and published history.
- Keep the [specification](SPECIFICATION.md), [API contract](API.md) and tests aligned when changing a rule. Record each teammate’s own rulebook approval in the [decision record](docs/DECISIONS.md#required-agreement-record).

## Evidence and review checklist

1. Follow the [local verification steps](README.md#testing) and run the relevant [browser checks](docs/QA_CHECKLIST.md) against a disposable database.
2. Report exact test results and distinguish mocks from real PostgreSQL. Record skips, unresolved issues and the head commit associated with the evidence.
3. Review authorization, errors, migrations, dependency changes and integration boundaries. Document a release or rollback plan when a change affects deployment.
4. Scan the diff with `git diff --check`. Stage the intended files and keep credentials, private puzzle content, browser artifacts and caches out of Git.
5. Preserve author attribution and record AI use in the [contribution record](docs/CONTRIBUTIONS_AND_AI_USE.md).

See the [database guide](DATABASE.md) for migrations and [deployment guide](docs/DEPLOYMENT.md) for release checks.
