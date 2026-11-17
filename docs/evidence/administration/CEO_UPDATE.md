# LIFE HIS Administration progress · 17 November 2026

The first Administration workflow is Service Center Master. An authorized IT Admin can add, find, edit, activate and deactivate service locations through the application. Each change is saved to PostgreSQL and records who made it, when it happened and what changed. A center used by an active department or service cannot be deactivated.

The original v14 HTML defines the ten Administration cards and the Service Center fields. Department and Service links are prepared in the database. Existing registration and scheduling remain part of LIFE HIS. Department Master and the other master editors await authorization.

The synthetic verification passed 24 automated checks, including the registration and scheduling regressions and two independent Chrome sessions for Administration.

## Two-minute demonstration

1. Open the [local Administration demo](http://127.0.0.1:4174/#admin) and sign in as the synthetic IT Admin.
2. Create an **Imaging Annex** with code **SC-IMG**, type **Diagnostic**, and location **Ground floor**. Search by the code to find it.
3. Open a second authorized session and change the location to **First floor**. Refresh the first session and show the change.
4. Show the two chronological audit entries with the original and new location. Use the read-only SQL in the owner walkthrough. Point out the actor and the timestamp.

[Owner walkthrough](../../learn/ADMINISTRATION_SERVICE_CENTER.md) · [Verification](README.md)
