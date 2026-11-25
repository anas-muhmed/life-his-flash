# Unified local LIFE HIS demo

Run `lifehis demo` to open the [dashboard](http://127.0.0.1:4182/#dashboard). Port 4182 serves the hospital and company workspaces. Earlier preview processes were stopped cleanly and their database folders and Git checkpoints were preserved.

| Login | Workspace |
| --- | --- |
| `it-admin` | Hospital A Administration, dashboard and read-only OP review |
| `reception` | Hospital A reception work |
| `it-admin-b` | Hospital B Administration, dashboard and read-only OP review |
| `reception-b` | Hospital B reception work |
| `super-admin` | [Company onboarding](http://127.0.0.1:4182/superadmin) |

The shared password is in the private `company-test-credentials` file. The local launcher enables short names only when a private `.company-preview/demo-password` file exists. Aliases resolve to the existing trusted identities. They use normal password verification and remain subject to the established permission checks. The local launcher changes only the five designated synthetic fixture accounts. New hospitals continue to set their own initial passwords.

The dashboard links to Administration and OP from one sign-in. The IT Admin's OP overview links to patient search, appointments and the token queue. Reception retains registration, booking and queue commands. Company operators use their separate account. Future clinical and financial modules remain pending.

The launcher fills an empty daily queue and appointment list in each seeded hospital through the existing reception API. The facility's date and idempotency keys make a restart safe. Existing activity takes precedence. Administration already has synthetic master data. Activity in the new examples is recorded by the normal database and audit path.

Use `lifehis db` or `lifehis sql` for the same preview's Hospital A database. The local reader can inspect Service Center and Department masters and their audit history. Patient records and patient history stay inaccessible through that reader.

```mermaid
flowchart LR
    Port[One port 4182] --> Staff[Hospital dashboard, Admin and OP]
    Port --> Company[Company Super Admin]
    Staff --> DB[(Selected hospital database)]
    Company --> Dir[(Company directory)]
```

Three checks for the owner. Which login can register a patient? Which account can activate a hospital? Which hospital does `lifehis db` inspect?

## Verification

- Chrome checked the IT Admin route through the dashboard, Administration, OP scheduling and the token queue. Separate sessions verified reception and company operator sign-in and isolated sample queues.
- `lifehis start` restarted the same PostgreSQL environment. `lifehis doctor` verified database identity and no patient or patient-history read privilege.
- The full npm test run with Chrome parity and the logical restore check passed 50 results with zero failed, skipped or cancelled. [Test transcript](verification.txt)
