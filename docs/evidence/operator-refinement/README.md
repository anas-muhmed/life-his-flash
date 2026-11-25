# Super Admin operator review

The isolated review runs on [port 4182](http://127.0.0.1:4182/superadmin). Start it from this worktree with `npm run company:preview`. The launcher creates the private, Git-ignored `company-test-credentials` file and reuses this worktree's PostgreSQL cluster on restart. The fallback on port 4181 remains at `b7fbc3a`.

## Record the demo

1. Sign in off-camera as **Company Operator**. Start on **Hospitals**. The four cards are counts from the company directory. **Active** means staff access is enabled.
2. Click **Ready to activate** and open **Orchid Hospital · Synthetic**. It was submitted through the onboarding API and reached Ready through the actual worker. Show **Staff sign-in locked**, the latest validation result and recent events.
3. Either activate Orchid, or submit a new synthetic hospital with a unique name, code and two unique `.test` emails. Enter passwords off-camera. While setup runs, explain that each hospital gets its own database. After validation, confirm activation and wait for **Active**.
4. Open **View Activity Log** to show this hospital's recorded events. Then use **Open staff sign-in** from its drawer. Use separate browser profiles for IT Admin and Reception. Orchid's initial staff logins live in the private `.company-preview/orchid-test-credentials` file.
5. Create a synthetic Service Center as IT Admin. Then register a synthetic outpatient as Reception, open the token queue, and call the token. End on the hospital Audit Log. To illustrate isolation, use another hospital's already signed-in profile and search for the same synthetic master code there.

## Review differences from v16

The company-only shell retains v16's fonts, teal actions, compact cards, table, drawer and confirmation patterns. **Hospitals** replaces the commercial tab label, and **Onboard hospital** describes one customer with one initial facility. Operational cards replace licensed beds and revenue. The detail drawer and filtered Activity Log surface only existing state and real events. Commercial controls, branch expansion and reset are outside this review.

The drawer presents the latest recorded setup or activation result. It does not assign individual completion states to database creation or migrations. The list and its counts cover the latest 250 requests. The activity view supports cursor paging. On narrow screens, the dense table scrolls inside its container. No new monitoring or live-health claims are included.

The authorized customer detail endpoint returns initial logins and latest validation evidence using a safe projection. The existing Activity Log endpoint accepts `customerId`, `before` and `limit`. Calls without a limit retain the array response for existing consumers. There are no schema or migration changes.

[Matched dashboard comparison, 1649 × 929](dashboard-comparison.jpg) · [Drawer, filtered activity and smaller viewports](workflow-and-responsive.jpg)

## Verification

- Chrome checked the original v16, 4181 fallback and 4182 operator dashboard at matched sizes. The review captures include 1649 × 929, 1024 × 768 and 390 × 844.
- Chrome smoke checks on 4182 covered the prepared Orchid drawer, the stable-ID Activity Log, an intercepted directory request failure and recovery, and the staff sign-in handoff. The smoke check left Orchid ready for the recorded demo.
- Focused test command after building: `HIS_COMPANY_EVIDENCE_DIR=/tmp/lifehis-company-review node --test tests/company-onboarding.test.mjs`.

Full regression command from the isolated worktree, with Chrome parity captures and the logical recovery check enabled:

```bash
pg_tools="$(realpath ../work/ceo-db-query/client/usr/lib)"
HIS_COMPANY_EVIDENCE_DIR=/tmp/lifehis-company-review \
HIS_BATCH1_EVIDENCE_DIR=/tmp/lifehis-admin-parity \
HIS_PG_BIN="$pg_tools/postgresql/18/bin" \
LD_LIBRARY_PATH="$pg_tools/x86_64-linux-gnu" npm test
```

The test runner creates disposable PostgreSQL clusters for writes. Node 24.22.1, Chrome 156.0.8078.47 and PostgreSQL 18.6 were used.

The focused run passed **8 of 8**. The complete run exited 0 with **50 passed, zero failed, zero skipped and zero cancelled**. [Test transcript](verification.txt)
