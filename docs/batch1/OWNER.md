# Batch 1 owner acceptance

Open [synthetic preview](http://127.0.0.1:4177/#admin) and sign in with the existing synthetic IT Admin account (`it.admin@lifehis.test`). If the preview is offline, run `npm run batch1:preview` in the repository. The preview uses the `batch1-dev` copy, not the original stopped `department-demo`.

1. Open **Organization Masters → Service Center Master**. Create a synthetic code such as `SC-DEMO16`. Pick an area, save, search it and reload. A new underscore code should be rejected. Store controls are visible and disabled pending a verified catalog.
2. Open **Department Master**, choose a parent and add a synthetic department. Reload before editing to confirm persistence. Try deactivating its parent while it is active and check the reason. Never use a live facility.
3. Open **Visit Type Master** and create a manual type. Confirm that the built-in visit types cannot deactivate. Set a follow-up duration between 1 and 365. Open **SOAP Master** and save example text under an existing department or consultant. This is reference configuration pending clinical integration.
4. Open **OPD Scheduling Master** and save a weekly template. A dated roster must be explicitly published on a date with no existing roster. Marking a date on leave should fail if it has booked or checked-in appointments.
5. Open **Role Master**. Create a scoped test role with **IP Management → Patient Chart → View**, then assign it to an existing synthetic account through **Employee Role Mapping**. Remove the assignment and look for the **Assigned** and **Removed** tags on staff role events in **Audit Log**. The Patient Chart capability is a demonstration and exposes zero records.
6. In **Hospital Settings**, change the synthetic display name and refresh to verify it. Open **Audit Log** and search for the new display name or the staff member who saved it. The search covers loaded events. Select **Load older events** to include more history. Confirm Super Admin is disabled for the hospital account.

```mermaid
flowchart LR
  A[v16 Administration] --> B[Verified staff session and action key]
  B --> C[Facility-scoped API transaction]
  C --> D[Business row in his]
  C --> E[Protected z_ history]
  E --> F[Redacted Audit Log]
```

*Manglish:* Hospital role grant cheythal maathram feature access kittum. Audit save fail aayal business change-um rollback aavum.

Check yourself: Who decides which facility a request can use? Why is a new feature denied until it receives a grant? If PostgreSQL rejects the history write, what should happen to the business row?
