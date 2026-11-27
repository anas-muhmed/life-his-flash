# V18 Accounts parity verification

Source: LIFE-HIS-Flash (18).html, SHA-256 281e70aed991e52c4e318e858ac83a4dfec92e22750ef3a22b4691252dd7c082. The downloaded original and repository reference matched. The builder extracts the Accounts forms, trees, selectors, and export templates. The connected adapter supplies database values and saves through Fastify.

| Screen | V18 controls preserved and connected |
| --- | --- |
| Group Master | Group Code, Group Name, Report Sort Order, searchable Under (Parent Group), Active/Inactive, placement preview, Reset / New, Save Group, tree search, Expand all, Collapse, add subgroup, select to edit, subgroup and ledger counts. |
| Ledger Master | Ledger Code, Ledger Name, Main Ledger checkbox, Account Type with the inline + control, searchable Under (Group), collapsible Additional Info with PAN Number, GST Number, Bank Account Number, IFSC Code and Address, Report Sort Order, Active/Inactive, Reset / New, Save Ledger, tree search, Expand all, Collapse, add ledger under a group, and select to edit. |
| Ledger tree and downloads | Group labels and bold group names, regular-weight ledger names, account types, main-ledger and status indicators, PDF account chart, and Excel ledgers and groups sheets. The downloads are generated from the current authorized chart. Requests are audited. |

The reference-only conditional tariff linkage chip remains dormant because the connected Accounts master has no contract with Administration's billing-group mappings. Existing authorized hospital navigation and database-backed counts are retained. The V18 sample tree is reference data. Migration 015 restores the 37 supplied account-type choices while retaining custom types. Existing chart records and historical audit rows are preserved. New ledger history omits PAN, GST number, bank account, IFSC and address. These fields remain available in the authorized ledger editor and the V18 exports.

## Evidence

- Chrome 156.0.8078.47, 1649×929 and 1024×768. The eight PNGs pair the supplied prototype with the 4183 synthetic Finance review at matching viewports. The 1024px layout stacks the cards if the available workspace cannot fit both panes. Counts and hospital header reflect the current synthetic login.
- [Synthetic preview preservation and migration 015](preview-migration.txt). The guard reconciled each database using its customer marker. Fingerprints cover the pre-existing business fields and audit rows. The check also matched all pre-existing account-type rows by ID. Both databases passed all 15 migration checksums and 28 audit coverage checks.
- [Regression output](verification.txt) records 58 passed, 0 failed, and 0 skipped. A separate build and [focused Accounts rerun](focused-tests.txt) records 8 passed. Tests provision disposable PostgreSQL clusters. Chrome creates a group, opens Ledger Master, selects a parent, adds an account type, checks Main Ledger, verifies bank validation, fills Additional Info, downloads both exports and reopens the saved ledger in a second session. API/database tests cover scoped access, reparenting and concurrent cycle rejection, append-only history, and rollback on audit failure.

Reproduce from the worktree, using local PostgreSQL client tools for the restore rehearsal:

~~~bash
proof="$(mktemp -d)"
mkdir -p "$proof/admin" "$proof/company"
HIS_BATCH1_EVIDENCE_DIR="$proof/admin" HIS_COMPANY_EVIDENCE_DIR="$proof/company" \
HIS_PG_BIN="/path/to/native/postgresql/bin" npm test
~~~

On Linux, supply the bundled client's library directory in LD_LIBRARY_PATH if the tools require it. Run only on synthetic development databases.

## Owner check

1. Open Accounts as the local `it-admin` test user. In Group Master, add a synthetic child under Asset and give it a report sort order.
2. In Ledger Master, select that child, add a type through the + button, enable Main Ledger and expand Additional Info. Use synthetic values only. A bank account without IFSC should fail validation.
3. Save, reload, find the same ledger in the tree, reopen it and download the Excel workbook. Open both sheets and check the parent and ledger.

~~~mermaid
flowchart LR
    Form[V18 form or tree] --> API[Fastify validates permission and inputs]
    API --> DB[(Hospital PostgreSQL)]
    DB --> History[(Protected audit history)]
    DB --> Tree[Updated Accounts tree]
~~~

Check your understanding: Where does the sort order survive reload? What happens if you move a parent under its own child? Why does the audit row have no bank number?

## Ledger form scrolling

The V18 prototype gives the Accounts grid a height based on the browser viewport and allows the Ledger form to scroll inside its card. At 1536×757, Chrome 156 measured a 448 px form area for 552 px of content in both the prototype and the previous connected build. The connected Ledger card now grows with its fields and validation messages. The workspace handles page scrolling, and a long ledger tree can still scroll within its own panel.

The connected form measured 552 px for 552 px of content at 1920×947, 1649×929, 1536×757, and 1024×768. Tested the Save button with incomplete fields and toggled Additional Info at all four sizes. The focused `node --test tests/finance-accounts.test.mjs` run passed 8 tests with zero failures or skips after `npm run build:web`.
