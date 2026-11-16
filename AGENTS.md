# LIFE HIS engineering rules

- Inspect reference v14, the v2 master, docs/CURRENT_STATE.md and affected source parity rows before editing. Preserve the recognizable interface, routes and workflow intent. Ask for a decision when a clinical, financial or legacy contract is unresolved.
- MODE 1 is discovery and teaching only. Start MODE 2 implementation only with owner authorization. Real data, PHI integration, production release and irreversible changes require separate explicit permission.
- Never expose patient data or secrets. Keep fixtures synthetic/isolated, real staff authorization and audit server-side, and user-visible success tied to committed behavior.
- PostgreSQL is authoritative. Protect patient context, quantities, money and state transitions with constraints, transactions and idempotency. Use provisional physical names inside repositories and migrations. Keep the API stable.
- Verify every working slice through real PostgreSQL and the UI, including independent sessions and relevant race/replay cases. Track action parity and factual status. Record exact tests/exit codes and reproducible benchmark data. Never invent metrics, hospital policies, credentials or completion.
- Update the checkpoint and evidence ledger. End each slice with an owner briefing, diagram, reproduction steps, failure modes and three comprehension checks.
