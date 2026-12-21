# DjongJS Governance

## Purpose

This document defines how DjongJS technical decisions, releases, and
maintainer responsibilities are made. It is effective when accepted by the
repository maintainers.

## Roles

### Maintainers

Maintainers are responsible for:

- Reviewing pull requests and preserving API compatibility.
- Running and protecting the CI, benchmark, security, and release gates.
- Triage and classify issues.
- Preparing releases and publishing npm artifacts.
- Moderating community spaces under the Code of Conduct.
- Recommending changes to this governance document.

### Security maintainers

Security maintainers may privately coordinate vulnerability response. They:

- Acknowledge security reports.
- Assess severity and affected versions.
- Prepare and coordinate patches and disclosure.
- Do not publish exploit details before a fix is available.

### Contributors

Contributors propose code, documentation, tests, plugins, and RFCs. No
contribution is guaranteed to merge.

## Decision process

Routine bugs and documentation changes may be merged by a maintainer after
review and passing CI.

The following decisions require an accepted RFC:

- Breaking public API changes.
- New public entry points or CLI commands.
- New security defaults or permission models.
- Database or routing behavior that affects compatibility.
- Changes to plugin contract or semver policy.
- Release or governance policy changes.

## RFC lifecycle

1. Copy `rfcs/0000-template.md` to `rfcs/NNNN-title.md`.
2. Open a pull request with status `Proposed`.
3. Maintainers and contributors discuss tradeoffs and migration impact.
4. Accepted RFCs move to `Accepted` and include implementation and release notes.
5. Implemented RFCs move to `Implemented`.
6. Rejected RFCs remain in the repository with rationale and status `Rejected`.

An RFC remains `Accepted` but not implemented until code exists and is covered
by tests. Minor spelling, documentation, or roadmap changes do not require an
RFC.

## Consensus and conflicts

Maintainers seek consensus. When consensus is not possible, the maintainer team
uses a recorded majority vote. The Lead Maintainer may break a tie. Any
maintainer may request a security or compatibility review before merge.

## Release authority

Only maintainers with repository and npm release permissions may publish.
The release workflow must verify:

- The tag matches `package.json#version`.
- Tests, syntax, API, editor, benchmark, and package gates pass.
- A changelog entry documents the release.
- The next major deprecation rules have been considered.

## Becoming a maintainer

Sustained contributors may be nominated by an existing maintainer. Nomination
requires majority maintainer approval and agreement to repository security and
conduct responsibilities.
