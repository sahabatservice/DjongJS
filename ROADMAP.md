# DjongJS Roadmap

This roadmap describes directions, not delivery guarantees. Items move only
after implementation and validation.

## Now

- [x] Core framework and batteries
- [x] CI across platforms and Node.js release lines
- [x] npm provenance and tag/version validation
- [x] API stability and semver policy
- [x] Benchmark and heap stability gate
- [x] Security hardening for MCP, SSE, WebSocket, CSRF, cookies, and HTTP SQL
- [x] Plugin compatibility contract
- [x] VS Code diagnostics and snippets

## Next

- [ ] Independent security audit and public threat model
- [ ] RFC governance adoption and maintainer nominations
- [ ] Official plugin starter and plugin verification process
- [ ] TypeScript declarations and editor autocomplete improvements
- [ ] Cross-runtime validation beyond Node.js
- [ ] Long-running soak tests and reproducible benchmark reports

## Later

- [ ] Community review for a stable 1.0 API
- [ ] Official deployment adapters
- [ ] Official observability integrations
- [ ] Stable package compatibility matrix
- [ ] Security incident simulation and response exercises

## Stable 1.0 exit criteria

1. Public APIs have at least one major compatibility cycle.
2. Security findings have independent review and no unresolved critical/high
   findings.
3. CI covers supported platforms and runtime lines.
4. Benchmarks and soak tests are reproducible.
5. Plugin, migration, deployment, and contribution contracts are documented.
6. Release, governance, and security response roles are staffed.
