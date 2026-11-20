# Owner walkthrough · one LIFE HIS app for two hospitals

Hospital A and Hospital B use the same screens and the same Fastify app. Each hospital has a separate database on the same PostgreSQL server. A **tenant** here means one subscribing hospital.

```mermaid
flowchart LR
    A[Hospital A staff] --> HIS[LIFE HIS sign-in and staff permissions]
    B[Hospital B staff] --> HIS
    HIS --> D[Trusted customer directory]
    D --> PA[Verified A login and pool]
    D --> PB[Verified B login and pool]
    subgraph PG[One PostgreSQL server]
        PA --> DA[(Hospital A database · his)]
        PB --> DB[(Hospital B database · his)]
    end
```

## What happens when you open a patient

1. Staff enter their own login and password. LIFE HIS knows which hospital database is allowed to validate that login. The hospital database verifies the password.
2. LIFE HIS issues a signed login session tied to that hospital. The browser cannot edit the hospital choice inside it.
3. On the next request, LIFE HIS checks the login session, selects the hospital’s connection, and asks PostgreSQL which database, login and hospital marker it sees. If they disagree, LIFE HIS stops before reading patient data.
4. Department Master follows the same path. The Department row and its audit history are saved in that hospital’s database. The staff member still needs the correct hospital role and facility permission.

Both hospitals can have the patient number `LH-00-91000`. In the test, opening this number in A returned **Hospital A Synthetic**. In B it returned **Hospital B Synthetic**. Both used facility `MAIN`, so the printed name came from the verified hospital’s settings, never from a shared `MAIN` value.

**Manglish:** *App onnu thanne. Oro hospitalinum swantham database undu. Login cheytha hospital-um database-il ninn kittunna hospital identity-um match aayaal maathram data edukum.*

## What 50 customers means

You would manage 50 database setups and runtime logins. The team should automate provisioning and migration checks. The app opens connections when needed and can close idle ones. The pilot defaults allow up to 16 open runtime connections per app process. The correct production limit still needs a workload test.

## Try the proof

Run the [pilot test command](../evidence/saas-pilot/README.md#test-and-recovery-routine). Look for the shared Department Master test, the wrong-pool rejection, and the separate restore. These tests provision their own disposable Hospital A and B. Keep the established LAN preview for Batch 1 acceptance.

Check yourself:

1. If both hospitals use patient number `LH-00-91000`, what tells LIFE HIS which chart to open?
2. Why is facility `MAIN` alone an unsafe report branding key?
3. If the shared PostgreSQL server goes down, which hospitals can be affected even though their databases are separate?
