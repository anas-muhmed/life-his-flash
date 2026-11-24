# LIFE HIS Flash

For the integrated synthetic review, use the [final stabilization handoff](docs/evidence/final-stabilization/README.md). It includes the 4181 preview, reviewer walkthrough, scope matrix and test evidence. The earlier slice and preview instructions below document their respective baselines.

The OP registration, appointment, check-in and consultant queue workflows run on Fastify, TypeScript and PostgreSQL with generated synthetic staff. The original [v14 HTML](reference/LIFE-HIS-Flash%20%289%29.html) and [v2 contract](reference/LIFE_HIS_Codex_Master_v2.md) are preserved.

## Start the synthetic app

Use Node 24 and npm from this package root. The local Linux launcher starts native PostgreSQL in the sibling work directory, without a Docker daemon or remote account.

~~~sh
npm ci
npm run local
~~~

Open [local registration](http://127.0.0.1:4173/#op). The launcher prints the path to its generated mode-0600 credentials file. Open that file locally to sign in with one of these aliases. Stop with Ctrl+C. Restart reuses the local database. Tests and benchmarks use separate disposable databases.

| Login | Facility and purpose |
|---|---|
| reception.one@lifehis.test | Main Campus registration and patient lookup |
| reception.two@lifehis.test | Independent Main Campus reception session |
| queue.viewer@lifehis.test | Main Campus queue view |
| branch.reception@lifehis.test | Separate synthetic branch |
| master.viewer@lifehis.test | Main Campus core master review |

The [owner exercise](docs/learn/SLICE_1_OWNER_BRIEFING.md) covers registration, search, queue, token preview, billing handoff and facility scope. It includes API and read-only SQL examples. Vite builds the local Tailwind, Lucide and font assets. [Local/Compose database preparation](docs/LOCAL_DATABASE.md)

## Slice 1 acceptance

See the [Chrome control audit](docs/evidence/slice-1-acceptance/UI_INTERACTION_AUDIT.md), [matched mobile-index comparison](docs/evidence/slice-1-acceptance/README.md) and [short walkthrough with Manglish notes](docs/learn/SLICE_1_ACCEPTANCE_WALKTHROUGH.md). The original mixed-search measurements are preserved separately.

## Slice 2 acceptance

Use **OP Appointments**, **Doctor Availability** and **Token Queue** after staff sign-in. The roster and policies in this build are synthetic. [Owner walkthrough](docs/learn/SLICE_2_OWNER_BRIEFING.md) · [Chrome control audit](docs/evidence/slice-2/UI_INTERACTION_AUDIT.md) · [Concurrency and performance evidence](docs/evidence/slice-2/README.md)

## Verify

~~~sh
HIS_CHROME=/usr/bin/google-chrome npm test
npm run benchmark
~~~

npm test builds and runs on disposable PostgreSQL and Chrome. The benchmark expects a built workspace and writes to sibling work by default. [Slice 1 results and reproduction](docs/evidence/slice-1/README.md)

## Engineering and discovery

| Review | Artifact |
|---|---|
| Implementation and restart | [Implementation progress](docs/implementation-progress.md), [journal](docs/ENGINEERING_JOURNAL.md), [checkpoint](docs/CURRENT_STATE.md) |
| Understand the 12 original modules | [Mode 1 blueprint](docs/HIS_SYSTEM_BLUEPRINT.md), [architecture](docs/architecture.md) |
| Follow patient and stock pathways | [Mermaid workflows](docs/END_TO_END_WORKFLOWS.md), [dependency matrix](docs/MODULE_DEPENDENCY_MATRIX.md) |
| Learn the original demo | [Mode 1 owner guide](docs/learn/HIS_FOR_OWNER.md), [Chrome baseline](docs/evidence/README.md) |
| Review action parity and risks | [Parity index](docs/prototype-parity-matrix.md), [311-action CSV](docs/prototype-action-parity.csv), [regression tracker](docs/RISK_REGRESSION_TRACKER.md) |
| Review rules, data and legacy | [Client decisions](docs/BUSINESS_RULES_AND_GAPS.md), [model](docs/data-model.md), [legacy mapping](docs/legacy-schema-mapping.csv), [integration plan](docs/legacy-integration-plan.md) |
| Performance | [Benchmark protocol](docs/metrics/README.md), [impact ledger](docs/metrics/engineering-impact-ledger.csv), [career evidence](docs/career/ENGINEERING_IMPACT.md) |
| Subsequent slices | [Plan](docs/PLAN.md), [agent rules](AGENTS.md) |

## Administration · Service Center Master

Run the Administration build with a separate synthetic database profile.

~~~sh
HIS_LOCAL_PROFILE=administration PORT=4174 npm run local
~~~

Open `http://127.0.0.1:4174/#admin` and use the synthetic `it.admin@lifehis.test` account from the launcher’s credential file. [Owner walkthrough](docs/learn/ADMINISTRATION_SERVICE_CENTER.md) · [Architecture and audit policy](docs/ADMINISTRATION_ARCHITECTURE.md) · [Evidence](docs/evidence/administration/README.md)

## Administration Batch 1

Use the [developer handoff](docs/batch1/DEVELOPER.md) for access registration, audit-table and API contracts. See the [owner acceptance guide](docs/batch1/OWNER.md) for the isolated version 16 preview and [verification ledger](docs/evidence/batch1/README.md) for results and pending policy decisions.

## Two-hospital synthetic review

Run `npm run saas:preview` from the integration worktree for the separate loopback preview on port 4179. The launcher provisions two disposable PostgreSQL databases. The [integration evidence and owner walkthrough](docs/evidence/saas-integration/README.md) give test accounts, migration and recovery details, and reproduction commands.

## Company Super Admin review

Run `npm run company:preview` from the final stabilization worktree for the persistent synthetic preview on port 4181. Use the local `company-test-credentials` file and the [final reviewer walkthrough](docs/evidence/final-stabilization/README.md). The [original onboarding checkpoint](docs/evidence/company-onboarding/README.md) has its own worktree and preview on port 4180.
