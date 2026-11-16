# Implementation progress

## Mode 2 · Slice 1

| Surface | [OBSERVED] verified local state |
|---|---|
| Platform | TypeScript, Fastify, generated OpenAPI, Vite and compiled Tailwind, lucide/font bundling, private PostgreSQL schema, migrations and fixture runner. Liveness and database readiness checked. |
| Identity and authorities | Per-staff DB-backed local session, active employee, permissions and facility scope per request. Sign-out and removed grants checked. Generated synthetic credentials in a protected local file. |
| Registration | Existing two-pane form and department/consultant picker. Typed validation and active roster check. Atomic patient, encounter, OP visit, token and audit. Replayed command returns existing IDs. |
| Search and other reads | Exact UHID/mobile, name prefix, scoped details and bounded queue. Staff-only core master inspection for departments, providers, services/tariffs and active role counts. |
| Handoffs | Persistent Waiting token, preview and browser Print action. OP Billing handoff remains Unposted. ABHA and future module workflows appear as unavailable or planned. |
| Verification | Eleven automated test results passed. Browser smoke through real API and PostgreSQL with five staff profiles, reload, dropped-response retry and facility/role denials. |
| Measurement | Search and registration baseline at 100,003 synthetic patients, three independent runs per profile, raw query plans and resource metrics. No optimization performed. |

[UNVERIFIED] Supabase/Auth and Docker Compose on this host, physical printing, later clinical and financial functions and full v14 parity. Local bindings remain synthetic. Review [results](evidence/slice-1/README.md), [journal](ENGINEERING_JOURNAL.md), [action parity](prototype-action-parity.csv), [owner briefing](learn/SLICE_1_OWNER_BRIEFING.md) and [remaining regressions](RISK_REGRESSION_TRACKER.md).

[PROPOSED] Slice 2 waits for approval. [Plan](PLAN.md)

## Focused Slice 1 acceptance

Verified selected-row print, stale-tab and same-tab operator changes, retry survival across reauthentication, roster reselection and unavailable controls. Retained migration 002 after the matched exact-mobile tests. Original evidence remains in its original location. [Acceptance record](evidence/slice-1-acceptance/README.md)
