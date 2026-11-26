# IT Admin access and operational Dashboard

The synthetic Finance review on port 4183 previously gave the built-in IT Admin role read-only OP permissions. Chrome reproduced a missing **New registration** button and the read-only registration message. Migration `014_it_admin_workflows.sql` grants 25 explicit permissions to the protected hospital IT Admin role. It covers the implemented Dashboard, OP, Administration and Accounts actions. Provisioning uses the same migration for new hospital databases.

The Dashboard uses the layout in [PR’s prototype](../../../reference/LIFE-HIS-Flash%20%2818%29.html) for the metric cards, quick actions and department chart. Its values come from persisted OP visits, the queue and non-cancelled appointments at the signed-in facility for its local date. **Refresh** reloads the summary and queue. **New registration**, **Book appointment** and **Open token queue** lead to the existing workflows. Placeholder occupancy, lab and revenue figures are omitted. The separate Walk-In workspace remains marked **Later**. The connected registration form supports Walk-in as a visit type. OP Billing supports the existing unposted handoff.

```mermaid
flowchart LR
  Role["Built-in hospital IT Admin"] --> Guards["Explicit API permissions"]
  Guards --> Tenant["Signed hospital"]
  Tenant --> Scope["Assigned facility"]
  Scope --> OP["Dashboard, OP and facility Administration"]
  Tenant --> Accounts["Hospital-wide Accounts"]
```

The Company Super Admin session stays separate. Scoped staff roles retain the permissions granted to them. Prototype-only modules remain marked **Later** in the hospital shell.

## Review

1. Open [Dashboard](http://127.0.0.1:4183/#dashboard) as `it-admin`. Use the existing local `finance-test-credentials` file. Refresh a tab already signed in to reload its permissions.
2. From **Quick actions**, open **New registration**, **Book appointment**, or **Open token queue**.
3. Open **Administration** and **Accounts** with that same staff session.

[Dashboard screenshot](dashboard-1649.png) · [OP registration screenshot](op-registration-1649.png)

## Evidence

- Live Chrome confirmed Dashboard, the connected OP views, Administration and both Accounts masters. It verified 10 hospital read endpoints returned HTTP 200, and confirmed a hospital session received HTTP 401 on the company session endpoint.
- A disposable Chrome check submitted registration from **Dashboard → New registration**. The token appeared in the queue, the visit and waiting counts each increased by one, and PostgreSQL attributed creation to the IT Admin. The regression also exercises booking, cancellation, check-in, queue completion and denial to another facility’s IT Admin.
- Applied migration 014 to the two verified customer databases in the isolated 4183 preview. Before and after fingerprints matched for account groups, types, ledgers, patients, appointments, tokens and departments. Hospital A retained eight groups, two types and three ledgers. Both databases passed migration checksum and audit schema validation. The separate 4182 preview remained available.
- An initial full run exposed a previous onboarding test that expected HTTP 403 for the new hospital’s IT Admin registration. The revised test checks HTTP 201, the Dashboard increment and denial from the other two hospitals. Its first rerun attempted redundant logins and missed a session cookie. Reusing the valid sessions made all eight company checks pass. The other 50 checks passed in the full run against the same application and database code. [Full regression transcript](verification.txt) · [Company rerun](company-onboarding-rerun.txt)

```bash
pg_tools="$(realpath ../work/ceo-db-query/client/usr/lib)"
proof="$(mktemp -d)"
mkdir -p "$proof/admin" "$proof/company"
HIS_BATCH1_EVIDENCE_DIR="$proof/admin" \
HIS_COMPANY_EVIDENCE_DIR="$proof/company" \
HIS_PG_BIN="$pg_tools/postgresql/18/bin" \
LD_LIBRARY_PATH="$pg_tools/x86_64-linux-gnu" npm test

HIS_COMPANY_EVIDENCE_DIR="$proof/company" \
node --test --test-reporter=tap tests/company-onboarding.test.mjs
```

## Quick checks

- Can IT Admin register a patient and manage a token? Yes, within the assigned facility.
- Where does the Dashboard get its totals? From the signed-in facility’s records in its hospital’s PostgreSQL database.
- Can the same login open company onboarding? Company onboarding requires its separate operator session.
