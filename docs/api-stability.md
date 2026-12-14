# API Stability and Release Policy

DjongJS uses Semantic Versioning 2.0.0. A release may contain only the changes
allowed by its version level.

## Stability levels

| Level | Meaning | Change policy |
| --- | --- | --- |
| Stable | Public package entry point, documented exports, CLI commands, and configuration | Breaking changes require a major release |
| Preview | APIs explicitly marked `@experimental` or `@preview` | May change in minor releases with migration notes |
| Internal | Modules under `src/core`, `src/batteries`, or `src/ui` not exported by package entry points | No compatibility guarantee |

Package entry points (`djongjs`, `djongjs/ui`, and `djongjs/client`) and the
`djong` CLI are stable unless an API is explicitly marked preview.

## Semver rules

- **Patch (`x.y.Z`)**: bug fixes, security fixes, performance improvements,
  documentation corrections, and test-only changes. Existing behavior must not
  change outside documented bug fixes.
- **Minor (`x.Y.z`)**: backward-compatible features, additions, preview
  graduation, and deprecation notices. Existing behavior and public exports
  remain compatible.
- **Major (`X.y.z`)**: breaking changes to stable APIs, including removed exports,
  changed function signatures or return shapes, changed CLI behavior, and
  incompatible configuration changes.

## Deprecation lifecycle

A stable API must not be removed in the same major line in which it is deprecated.

1. Mark the API as deprecated in JSDoc and documentation.
2. Emit a warning only once per process for runtime APIs.
3. Keep the old API functional for at least one minor release and until the next
   major release.
4. List the replacement and removal target in `CHANGELOG.md`.
5. Remove it only in the next major release.

Deprecation warnings must never break HTTP responses or CLI JSON output.

## Compatibility checks

Before a release, maintainers run:

```bash
npm run check
npm test
npm run api:check
npm pack --dry-run --json
```

Stable package entry points are listed in `package.json#exports`. Adding a
new export is a minor release. Removing or changing an existing export is a
major release. Preview APIs must be identified in source JSDoc and docs.

## Release checklist

1. Update `package.json#version`.
2. Update `CHANGELOG.md` under the release heading.
3. Document deprecations and migration steps.
4. Run the complete compatibility and test checks.
5. Create tag `v<major>.<minor>.<patch>` only after CI passes.
6. Verify that the tag matches `package.json` automatically during publish.
