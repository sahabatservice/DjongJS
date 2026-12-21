# Benchmarking and Stability

DjongJS benchmarks run against `app.fetch(Request)` with no TCP server and no
third-party packages. This measures framework dispatch and response construction
rather than loopback networking.

## Run a benchmark

```bash
npm run benchmark
# or
node --expose-gc ./scripts/benchmark.js 10000
# or
node ./bin/djong.js benchmark 10000
```

The JSON result includes runtime, platform, request count, elapsed time,
requests per second, and heap growth.

Benchmark results vary across hardware and cloud runners. Compare relative
trends, not absolute rankings. Store results next to a commit SHA so changes
can be attributed to a specific implementation.

## Stability gate

`tests/benchmark.test.js` runs 5000 in-process requests and fails if the heap
grows by 16 MiB or more after garbage collection. It is a bounded leak detector,
not a capacity ceiling or promise of production throughput.
