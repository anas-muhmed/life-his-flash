# Slice 1 Chrome interaction audit

The inventory covers the new application’s visible interactive elements and conditional controls. Controls with identical behavior are grouped and their variants are named. Decorative icons, timestamps, summary cards, brand links without a target, and plain table cells have no action. Native password reveal and select-menu chrome belong to the browser. The original v14 demo remains a separate reference.

| Surface and control variants | Final classification | Chrome check |
|---|---|---|
| Sign-in Staff email, Password, Sign in | WORKING_AND_VERIFIED | Incorrect credentials produce an error. Valid local credentials start a staff session and reveal authorized controls. |
| Sidebar Collapse navigation and Expand navigation | WORKING_AND_VERIFIED | Enter and click toggle width and aria-expanded. The collapse control keeps keyboard focus across render. |
| New registration in the sidebar, Dashboard, and OP page header | WORKING_AND_VERIFIED | All enter the OP form. The mounted form focuses mobile when opened from the OP header. |
| Dashboard, OP Management, OP Billing, Administration sidebar routes | WORKING_AND_VERIFIED | Four headings and aria-current checked. Billing opens an unposted handoff or instructions. Administration shows a denial for reception and real core master reads for the reviewer. |
| IP Management, Doctor Workbench, Nursing, IP Billing, Pharmacy, Laboratory (LIS), Purchase, Inventory / Stores sidebar routes | FUTURE_SLICE | Each route carries a Later marker and opens a named unavailable page. |
| Sign out | WORKING_AND_VERIFIED | Signs out and clears the form, preview and displayed records. A sibling tab exits its stale session. Another login in the same tab uses its own scope. |
| Global patient search, Ctrl+K, Escape, View patient | WORKING_AND_VERIFIED | Shortcut focuses search. Name prefix, exact UHID, exact mobile, no-hit and cross-facility paths exercised. Escape clears the dropdown; View patient loads scoped details. |
| Search detail Close and OP bill | WORKING_AND_VERIFIED | Close dismisses details. OP bill opens the unposted handoff for the chosen patient. |
| Dashboard Open token queue, OP Registration tab, Token Queue tab | WORKING_AND_VERIFIED | Opens corresponding form and queue. Empty and populated queues checked. Queue Observer cannot open OP Registration or search patients. |
| OP Appointments, Walk-In, Doctor Availability | FUTURE_SLICE | Each tab points to its own unavailable panel, with no submit or success state. |
| OP Mobile number, First name, Last name, Age, Date of birth, Address | WORKING_AND_VERIFIED | Lookup hint, values and backend validation exercised. Invalid date rejection and roster rejection do not commit a patient. |
| Sex options Female, Male, Other | WORKING_AND_VERIFIED | Every option selects. Server-backed path exercises the stored result. |
| Category options General, Senior citizen, Staff, Corporate, BPL / Scheme | WORKING_AND_VERIFIED | Every category selects and the chosen value is included in the registration request. |
| Blood group Not recorded, A+, A−, B+, B−, AB+, AB−, O+, O− | WORKING_AND_VERIFIED | Every display option selects. |
| Department select and all visible consultant cards | WORKING_AND_VERIFIED | Both Main Campus departments and their three active doctors tested. A deactivated consultant is removed after a rejected request while the user's details stay in the form and a fresh selection is required. |
| Visit label Walk-in, Appointment, Teleconsult, Emergency | WORKING_AND_VERIFIED | All four select as labels. The explanatory copy distinguishes labels from scheduling or clinical actions. |
| Payment handoff Cash, UPI, Card, Pay later | WORKING_AND_VERIFIED | All four select. Pay later appears on the unposted preview. |
| Link ABHA & auto-fill | FUTURE_SLICE | Disabled with visible Slice 1 explanation. |
| Register & generate token | WORKING_AND_VERIFIED | Valid registration, field failures, dropped response, same-key replay, different-payload conflict and cross-session persistence exercised. |
| Start a different submission and native Cancel / confirmation | WORKING_AND_VERIFIED | Cancel retains the unresolved key. Explicit acceptance allows a fresh request. |
| Register another | WORKING_AND_VERIFIED | Returns to a cleared registration form. |
| Current registration Print token slip and Print token | WORKING_AND_VERIFIED | Preview is tied to the current confirmed result. The header control is disabled when there is no such result. |
| Per-row Token slip, dialog Print, Close and Escape | WORKING_AND_VERIFIED | Older of two tokens selected deliberately. Print invokes the browser action. Chrome PDF rendering contains the chosen slip and excludes the other patient and shell. No physical printer was used. |
| Preview OP Billing and Back to OP Management | WORKING_AND_VERIFIED | Keeps the chosen patient and handoff payment choice. Billing remains Unposted. |
| Payment posting, appointment booking/checking in and administration mutations | FUTURE_SLICE | No active posting, booking or editing control is offered. |
| Original v14 fake print, demo login picker and other simulated actions | DEMO_ONLY | Contained in the original reference, outside the new application’s visible controls. |

## Broken in scope and resolved

| Before | Repair and proof |
|---|---|
| BROKEN_IN_SCOPE · The header print could choose the first available queue row silently. | Header print uses the confirmed registration only. Queue rows provide explicit per-token slip actions. Chrome PDF proof checks the selected patient. |
| BROKEN_IN_SCOPE · Sign-out cleared an unresolved request key before the operator could retry. A sibling tab could keep stale staff UI after cookie changes. | Retain only the opaque key under staff and facility until definitive response or explicit discard. Same-origin tabs clear stale staff UI. The server checks submitted context against the authenticated cookie and rejects a mismatch with 409 SESSION_CHANGED. |
| BROKEN_IN_SCOPE · A consultant removed after the form loaded remained selectable from stale options after a rejected save. | Reload roster after that rejection. Keep entered patient details and require explicit doctor reselection. |
| BROKEN_IN_SCOPE · Whole-shell refresh could remove open dialogs, replace the consultant queue panel, and drop keyboard focus on navigation controls. | Keep the dialog outside the shell, persist its queue view state, and restore focus for selected controls. |
| BROKEN_IN_SCOPE · “Collect …” implied a payment operation, and several later controls looked active without a clear boundary. | Use Preview OP Billing, Later markers, unavailable panels and a visible ABHA explanation. |

[Chrome and regression output](tests.txt) · [Acceptance summary](README.md)
