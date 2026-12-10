# Contributing to CodeMafia

## Development Workflow

- Create a feature or fix branch from the latest `main`.
- Coordinate changes that affect gameplay rules, API contracts, or database schemas.
- Submit a pull request with a clear description of changes and testing evidence.
- Request an independent review when possible.
- Ensure all three required CI checks pass: Backend, Frontend, and Integration.
- Preserve existing branches, commit history, and contributor attribution.
- Keep documentation and tests consistent with application changes.

## Testing and Code Quality

Before submitting changes:

- Run relevant backend, frontend, and browser tests.
- Use a disposable database for database testing.
- Review authorization, validation, security, and integration behavior.
- Run `git diff --check` to identify formatting issues.
- Keep credentials, private challenge answers, temporary files, and caches out of Git.
- Document significant changes and accurately disclose AI-assisted development.

## Related Documentation

- [Game Specification](SPECIFICATION.md)
- [API Documentation](API.md)
- [Database Documentation](DATABASE.md)
- [Quality Assurance and Testing](docs/QA_CHECKLIST.md)
- [Deployment Guide](docs/DEPLOYMENT.md)
- [Game and Technical Decisions](docs/DECISIONS.md)
- [Team Contributions and AI Use](docs/CONTRIBUTIONS_AND_AI_USE.md)