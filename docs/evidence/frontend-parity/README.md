# Service Center frontend parity

The earlier screen used a separate renderer, a five-column grid and new forms. The build now generates an editable application copy from the exact v14 reference, SHA-256 2653117d3b518af4aaeb8ae954b38d4ab0924faa5f7b2e503534772739373127. It reuses the original sidebar, breadcrumbs, header, card grid, labels, table, badges, forms, switches, styles and browser event bindings. The bridge authenticates through the current staff session and connects Service Center list, search and writes to the existing APIs. Drafts stay in memory. Backend authorization, validation, migrations, metadata and history are unchanged.

## Chrome comparison

At 1649 × 929, both versions show ten cards in one row. The narrow captures compare the same grid at 900 × 800. Chrome exercised search, Add/Edit, Escape, keyboard switching, separate authorized sessions, and refresh persistence.

- [Original](reference.png) · [Before](before.png) · [Corrected](after.png)
- [Original Add](reference-modal.png) · [Corrected Add](after-modal.png) · [Corrected Edit](after-edit.png)
- [Original narrow](reference-900.png) · [Corrected narrow](after-900.png)
- [Chrome, API, PostgreSQL and registration tests](test-run.txt)

Remaining differences are the real staff/facility identity, omitted mock sidebar counts and partially loaded relationships. Status updates use the original row switch. The Edit modal keeps its status field visible and directs staff to that switch. Audit Log, Reset Demo Data, Hospital Settings, notifications and other Administration cards report that they are unavailable. Header patient search on this screen is read-only. Connected OP patient search still works in OP. Sidebar navigation opens the existing connected routes.

## Fixtures

SC-CAS, SC-RAD, SC-IPB and SC-PHA were missing. The isolated parity profile adds those four by scoped code. Main starts with seven active centers and one inactive center. The previous zero counts came from null foreign keys in a smaller fixture. General Medicine maps to SC-OPD, Cardiology to SC-CSB, and the existing CON001 and REG001 services to SC-OPD. Only null links for matching records are populated. The remaining v14 Department/Service catalog and crosswalk are pending, so real counts are labeled partial and unmapped counts Pending. Existing records and mappings are preserved.

Demo URL is http://127.0.0.1:4175/#admin. Launch with HIS_LOCAL_PROFILE=frontend-parity PORT=4175 npm run local. Use the synthetic IT Admin from the isolated profile credential file.
