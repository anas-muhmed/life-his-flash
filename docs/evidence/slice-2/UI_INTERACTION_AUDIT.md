# Slice 2 Chrome interaction audit

[OBSERVED] Chrome used independent contexts for two Main Campus receptionists, a Main Campus queue observer, and a Branch receptionist. The browsers talked to Fastify and disposable PostgreSQL. The inherited Slice 1 suite still covers registration, search, staff switching, navigation, and billing handoff. Only its two formerly unavailable tab expectations were advanced to the live panels.

| Control | Classification | Result |
|---|---|---|
| OP Appointments and Doctor Availability tabs | WORKING_AND_VERIFIED | Both panels load. Queue observer sees both tabs disabled. |
| Appointment date | WORKING_AND_VERIFIED | Native date input limits the facility window. Selecting fixture day +2 showed the leave closure and zero free slots. Out-of-window and invalid dates denied by API test. |
| Refresh schedule, consultant select and available slot buttons | WORKING_AND_VERIFIED | Two desks selected the same dated slot. The loser got a conflict and a disabled Booked slot. Refresh after cancellation showed it available. |
| Patient lookup, Find patient and patient result choice | WORKING_AND_VERIFIED | Asha Fixture and Ravi Fixture selected independently in separate contexts. Patients remained scoped to their facility. |
| View slots from Doctor Availability | WORKING_AND_VERIFIED | Opened the same dated appointment grid for the selected consultant. |
| Book appointment | WORKING_AND_VERIFIED | One Chrome POST returned HTTP 201, one returned 409. The losing browser showed the conflict. |
| Cancel appointment and browser confirmation | WORKING_AND_VERIFIED | Dismiss left Booked. Accept retained Cancelled history and freed the slot. |
| Check-in & issue token, View check-in | WORKING_AND_VERIFIED | Simultaneous arrival and second-session replay after reload returned the same token ID. A successful check-in replaced the write label with View check-in. |
| Print checked-in token, token slip, Close and Print | WORKING_AND_VERIFIED | Opened the selected token dialog, matched its code, invoked the browser Print handler and closed it. The existing Slice 1 suite also checked a Chrome print PDF. Physical output is unverified. |
| Consultant queue and Refresh queue | WORKING_AND_VERIFIED | Filtered to DR01; a second desk refreshed and saw the other desk's Done. Unfiltered summary remains the default and has no mutation controls. |
| Call next, row Call, Skip and Done | WORKING_AND_VERIFIED | Skip reordered Waiting, a stale Call showed a conflict, Call next used the new first Waiting token and explicit Done allowed the next Call. Queue observer saw view/print access. |
| Retry schedule on a load failure | WORKING_AND_VERIFIED | Uses the same GET as Refresh schedule. Chrome aborted the initial GET and used Retry schedule to recover. |
| Walk-In tab | FUTURE_SLICE | Opens an explanatory unavailable panel. |
| Roster/leave editing, overbooking, rescheduling/SMS, clinical Workbench, self-service and charges | FUTURE_SLICE | No enabling operation or simulated success on scheduling/queue panels. Doctor Availability explicitly labels roster/leave editing as future work. |

No unresolved broken in-scope controls or demo backend buttons were observed in this pass. Scope covers the local desktop Chrome fixture. [Booking conflict](booking-conflict.png) · [Selected print slip](token-slip.png) · [Consultant queue](consultant-queue.png) · [Test log](test-run.txt)
