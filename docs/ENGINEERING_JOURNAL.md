# Engineering journal

## 16 Nov 2026 · Mode 2 / Slice 1

- Owner authorized Slice 1 only. Mode 1 audit is the comparison reference. Exact v14 and v2 master remain in reference/.
- Docker CLI and Compose are installed, but Docker daemon access returned permission denied for this account. No PostgreSQL CLI/server was installed on PATH. Selected a workspace-only native PostgreSQL process via embedded-postgres for local development, integration and measurement. Compose remains available for operators with an authorized daemon.
- Use scoped synthetic staff sessions, generated per workspace, with server-side role lookup. No credentials are logged or committed. Supabase deployment and actual hospital authorities remain pending.
- PostgreSQL registration links patient, encounter, visit, Waiting token, command key and real actor audit in one transaction. Facility composite foreign keys guard relationships and the retry key prevents duplicate posting. Shared phone is a lookup hint.
- Next check: build the v14-compatible registration UI and run real PostgreSQL/API/browser verification. Benchmark only after the complete functional baseline works.

### Build, debugging and verification

- Built the registration desk, patient search, Waiting queue, print preview and unposted billing handoff with a v14-style shell. Compiled local styling and bundled icons/fonts. The preserved HTML hash is unchanged.
- The initial end-to-end attempts returned 500 on the locked roster query. The runtime role lacked the privilege required for a direct SELECT FOR SHARE. Replaced that query with a non-public SECURITY DEFINER function with a pinned search path that only validates and locks the scoped roster. Integration then passed under lifehis_app. Verified denial of runtime audit changes and cross-facility encounter inserts.
- Added strict validation for malformed calendar dates, control characters and unknown fields. After a client lost the successful registration response, the browser retained only its opaque key. Re-entry after reload returned the same patient/token, with one patient row in the database.
- npm test exit 0. 11 passed, including Fastify/DB tests and Chrome with five independent profiles. Concurrent same-key requests produced one create and eleven replays. An injected audit failure rolled back the whole command. See [test output](evidence/slice-1/tests.txt).
- Initial verified implementation checkpoint 0e57b8961cfbcc5e898cdd71cf103917da2f61f7. [Source manifest](evidence/slice-1/source-manifest.sha256).
- The initial native DB run established search and registration baselines. Repeated the complete test and benchmark protocol after verifying the launcher fix. Final measured source commit 709c69351bb6979ee3850956bdaddb6fb0b6650f. Search at 50 paced VUs had median p95 62.38 ms with two DB calls. Registration at 10 paced VUs had median p95 57.31 ms with 12 DB calls. All 960 write effects reconciled. Exact mobile used a sequential scan. These are baseline observations, with no optimization claim. [Measured evidence](evidence/slice-1/README.md).
- Plan checkpoint: Slice 2 awaits the owner. Retain existing results and capture date, capacity, role and charging policy before live scheduling. [Tracked v14 regressions](RISK_REGRESSION_TRACKER.md) and [owner exercise](learn/SLICE_1_OWNER_BRIEFING.md).

### Standalone launcher review

- Discovered a 57P01 idle-pool termination error during SIGTERM, even though normal startup and sign-in passed. Added sanitized idle-pool handling and put the embedded runtime in a supervised worker that drains the HTTP server and both pools before PostgreSQL. Used a dedicated IPC message to avoid the embedded wrapper’s global shutdown hook. Verified startup and staff auth across two restarts, and graceful SIGTERM and SIGINT exits. [Launcher evidence](evidence/slice-1/launcher.txt)
- Re-ran the five original high-risk repros as part of the v14 handler suite. The original defects remain tracked with exact target regression scenarios for later slices. [Rerun](evidence/slice-1/v14-regression-rerun.json)
