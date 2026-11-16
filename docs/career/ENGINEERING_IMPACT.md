# Engineering impact evidence

[OBSERVED] Mode 1 source inventory and isolated v14 UI/gap evidence exist. Technical optimizations or production adoption have no evidence yet. Internal tracking only. Employer permission for release of any claims/artifacts is [CLIENT DECISION].

| Area | Exact contribution and issue | Baseline / after | Artifact, environment and correctness check | External disclosure |
|---|---|---|---|---|
| Backend/PostgreSQL | PENDING. Retain individual contribution and technique | NOT_MEASURED | PENDING | PENDING |
| Platform/DevOps | PENDING. Include restore or deploy evidence | NOT_MEASURED | PENDING | PENDING |
| Engineering ownership | Mode 1 source mapping and simulated risk reproduction, attributable engineering work begins on authorized slices | Workflow evidence, not a speed claim | v14 Chrome route and targeted probes, [evidence](../evidence/README.md) | PENDING |

Proposed future bullet template. “Optimized [exact HIS workflow] by [measured change], reducing [metric] from [before] to [after] ([delta]) under [documented workload], while preserving [invariant].” For platform work use “Built [exact capability], demonstrating [measured verification outcome].” Add commit, test command, environment, limits, operator outcomes only if verified, and reviewer. Preserve confidentiality and existing UI attribution.

## Slice 1 internal evidence

[OBSERVED] Implemented and locally verified the registration command and scope checks through browser, API and PostgreSQL. Tested 12 concurrent retries with one persisted registration. Captured a baseline with three repetitions under documented synthetic workloads. There is no measured performance delta, production evidence or authorship claim for the original UI. [Source and evidence](../evidence/slice-1/README.md)

## Slice 2 internal evidence

| Area | Exact contribution and issue | Verified result | Reproduction and limits |
|---|---|---|---|
| PostgreSQL concurrency | Reproduced overlapping claims via staged v14 handler calls. Implemented facility-scoped live-slot uniqueness and meaningful API conflict handling. | One persisted booking per contested slot. API, direct runtime-role insert and independent Chrome contexts verified this invariant. | `npm test`, `node bench/scheduling.mjs`, synthetic local PostgreSQL. Original handler evidence is a correctness baseline. |
| Check-in transaction | Added exact appointment linkage, row lock and recoverable committed-result lookup. | Competing receptionists received one set of IDs, and forced event failure rolled back the encounter, visit and token. | Raw test log, Chrome and baseline timing in [Slice 2 evidence](../evidence/slice-2/README.md). |
| Benchmark instrumentation | Collected scope-preserving workflow latencies, query counts, row reconciliation and per-statement plans. | First local scheduling baseline on 27 synthetic patients and 224 seeded slots. | Reproducible synthetic observation. Production scale and performance delta are unverified. |

These are internal engineering artifacts. A resume claim should state the person's actual contribution and approved disclosure scope. Employer approval remains [CLIENT DECISION].
