# Services & Tariff Master

Worktree `lifehis-finance-accounts`, branch `milestone/finance-accounts`, starting HEAD `52d3967`. The existing staged reconciliation, Billing Group change and Department preview edits are retained. The supplied v18 HTML and the tracked reference both have SHA-256 `281e70aed991e52c4e318e858ac83a4dfec92e22750ef3a22b4691252dd7c082`.

The v18 prototype grouped services through the Service Group hierarchy and used those groups for its OP/IP and Doctor Workbench eligibility. Its employee tariff records had a service ID and its default selection was explicit. Its bulk editor applied a percentage to the selected catalogue in the prototype. The connected project has a service catalogue before this change, but its consultant tariffs are keyed only by facility, consultant and visit type. No defensible row-level coverage, tariff range or default marker can be derived. Those indicators, bulk revision and separate Consultation Charge Tariff management are pending.

Migration `018_services_tariff_master.sql` extends the existing `his.services` table. Classification is a fixed attribute independent of the optional accounting Service Group link. A composite foreign key enforces the service's facility and group type. A second composite foreign key protects the department assignment, and the existing Service Center foreign key and active-center dependency remain in force. Create/edit validate references against the active masters and status changes are revision checked. Existing group parent and ledger mappings retain their identities. Legacy service classification, department, insurance and GST values remain unspecified where there was no stored value. Two legacy rows per hospital's Main facility appear as Unclassified and can be reviewed explicitly.

Standard and insurance rates use integer paise. The form requires a supported GST value from v18 (0, 5, 12 or 18), with no category-derived tax or insurance calculation. A blank insurance tariff is NULL and is displayed as a dash. Status changes affect the existing active-service read contract. The module has no posting workflow and does not modify financial transactions.

```mermaid
flowchart LR
  A[Admin service form] --> B[Facility-scoped catalogue API]
  B --> C[his.services]
  C --> D[Department and Service Center]
  C --> E[Optional accounting Service Group]
  C --> F[his.z_services]
  E --> G[Existing ledger mappings]
```

The existing audit trigger records staff, prior values and new values in the write transaction. The facility Audit Log has a service projection. Only the protected IT Admin template receives the new view and write permissions at migration time. The existing role feature registry exposes both permissions for delegation.

## Review and reproduce

- Start the profile with `npm run finance:preview` when 4183 is free. Existing review databases must match the checksummed migration bundle. Migration 018 was applied with the established runner after checking each database's owner, local cluster directory, published tenant ID and readiness. Service, audit and accounting-group fingerprints matched before and after. See [migration evidence](preview-migration.jsonl).
- Run `node scripts/seed-review.mjs --finance-review --services-only` on the running review. The seed uses authenticated API requests and refuses other environments. Hospital A has 36 samples, six per category. Hospital B has 24, four per category. The second run inserted zero in both. Both runs checked the opposite hospital prefix returned zero and matched all seed records to attributed audit inserts. See [first run](seed-first.json) and [repeat run](seed-repeat.json).
- Open [Services & Tariff Master](http://127.0.0.1:4183/reference-admin.html?master=Services+%26+Tariff+Master#admin) as the existing synthetic IT Admin. Select Lab, choose Demo A Diagnostic Support, search “peripheral smear,” and try the status filter. Use Add service to inspect the six classifications. Review moves and activity in Audit Log. If a reference becomes inactive, select an eligible replacement. A stale revision calls for reloading before retrying.
- Run `node scripts/capture-services-tariff.mjs` to compare screenshots and browser measurements. The script counts rows fully inside their visible catalogue area after accounting for clipped or scrollable ancestors. No scroll and no zoom changes before measurement.

| CSS viewport | v18 leading row height | Connected standard row | Complete visible rows | Catalogue height | Horizontal scrolling |
|---|---:|---:|---:|---:|---|
| 1920 × 940 | 67.75 px | 31 px | 8 → 20 | 547 → 629 px | None in either |
| 1366 × 768 | 67.75 px | 31 px | 5 → 14 | 359 → 457 px | v18 only |

Chrome 156, 100% browser zoom, device pixel ratio and visual viewport scale 1. Some v18 rows have different heights depending on employee details and wrapping. Long connected cells disclose the whole value on hover or keyboard focus, with all financial columns retained. Below the table's minimum width, horizontal scrolling is local to the table. Category, search, department and status filters compose on the server before stable code-ordered pagination (50 rows). No employee-wise or Default badges are shown until supported by real service-linked records.

[Raw dimensions](metrics.json) · [V18 desktop](v18-1920.png) · [Connected desktop](connected-1920.png) · [V18 laptop](v18-1366.png) · [Connected laptop](connected-1366.png) · [Add service laptop](form-1366.png)

## Checks for the owner

1. Where do you choose the six classifications, and where do you choose a Service Group that carries ledger relationships?
2. Why does the legacy Consultation Charge row show Unclassified?
3. Which record links would we need before showing employee tariff coverage or a default consultation badge?

## Verification and checkpoint

- `npm run build` exited 0. The existing Vite large-bundle notice still appears.
- Final [focused tests](focused-tests.txt) passed 2/2. The browser created a service, reloaded, edited its classification and insurance tariff, and deactivated it. The test read back the exact paise values from PostgreSQL. The API test covers permissions, cross-facility rejection, same-group validation, group-type protection, stale/concurrent edits, pagination across 55 records, duplicate codes, metadata, before/after audit and rollback on audit failure.
- [Relevant regression run](regressions.txt) passed 24, failed 0, skipped 1. It includes Administration, Department Master, Finance Accounts, migration upgrades and two-hospital workflows. The optional logical backup rehearsal was skipped. The focused rerun exercised the final group dependency error handling.
- Final [review capture](browser-checks.txt) exited 0. It checked exact classifications, the combined lab/search/department/status filters, and layout at both sizes. The repeated seed and the existing two-hospital suite verified isolation.
- HEAD remains `52d3967`. This delivery remains in the working tree alongside the previously staged changes. Git author identity is unconfigured for this worktree.
