# Engineering journal

## 16 Nov 2026 · Mode 2 / Slice 1

- Owner authorized Slice 1 only. Mode 1 audit is the comparison reference. Exact v14 and v2 master remain in reference/.
- Docker CLI and Compose are installed, but Docker daemon access returned permission denied for this account. No PostgreSQL CLI/server was installed on PATH. Selected a workspace-only native PostgreSQL process via embedded-postgres for local development, integration and measurement. Compose remains available for operators with an authorized daemon.
- Use scoped synthetic staff sessions, generated per workspace, with server-side role lookup. No credentials are logged or committed. Supabase deployment and actual hospital authorities remain pending.
- PostgreSQL registration links patient, encounter, visit, Waiting token, command key and real actor audit in one transaction. Facility composite foreign keys guard relationships and the retry key prevents duplicate posting. Shared phone is a lookup hint.
- Next check: build the v14-compatible registration UI and run real PostgreSQL/API/browser verification. Benchmark only after the complete functional baseline works.
