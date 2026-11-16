# Mode 1 evidence and reproduction

[OBSERVED] Recorded against the preserved reference on 16 Nov 2026, Asia/Kolkata. The prototype business date stays at 14 Nov 2026. These are isolated fixture checks. Chrome 156.0.8078.47 and Playwright 1.65.1 were used, 1440×1000 viewport. The Tailwind and icon CDNs loaded. No uncaught page errors or failed requests were recorded during smoke.

| Evidence | Result | Artifact |
|---|---|---|
| Exact source identity | Two Downloads copies of 680,221 bytes matched SHA-256. The preserved copy matches them. | [Reference HTML](../../reference/LIFE-HIS-Flash%20%289%29.html) |
| Static + runtime registry | 311 ACT definitions match runtime. 12 routes, 25 MODALS, 7 DRAWERS, 53 seed keys, 53 features and 78 explicit action permission mappings. | [Surface](source-surface.csv), [roles](source-roles.csv), [parity](../prototype-action-parity.csv) |
| Chrome navigation and real UI form | All 12 routes and 53 permission-feature screens render under demo System Admin. Registration form click adds one patient/token and no OP bill. Reload retains entry. Fresh browser context has no entry. | [Smoke result](browser-smoke.json) |
| Focused handler probes | Two staged patients claimed same appointment slot; Hold changed no DB. Refund cancelled two matching queued lab orders. Partial dispense dropped out of Pending. Receipt replay credited twice. Discharge removed admission and marked bed Cleaning. | [Probe result](handler-probes.json) |
| Visual baselines | Full desktop viewport at default route states. Shows brand, shell, action bars and primary working panes. | [Dashboard](v14-dashboard.png), [OP Management](v14-op.png), [Purchase](v14-purchase.png) |

[UNVERIFIED] Full UI sequences for every action/role, integrations/device printing, live staff identity and concurrency, accessibility/mobile parity, API/DB performance and regulated clinical or financial behavior. Direct handler probes stage stale/retry state instead of reproducing the entire UI sequence. The two contexts are browser storage partitions and use demo identities. They establish isolation of local writes.

## Reproduce

From the package root:

~~~sh
sha256sum 'reference/LIFE-HIS-Flash (9).html' reference/LIFE_HIS_Codex_Master_v2.md
python3 -m http.server 8765 --bind 127.0.0.1 --directory reference
~~~

Expected SHA-256 for the HTML is 2653117d3b518af4aaeb8ae954b38d4ab0924faa5f7b2e503534772739373127. The v2 master is 3a8eab326d3a79d88e23d0c10a984e12e4841f1ba13441a024093083b5165ece.

In a second terminal, from the same root:

~~~sh
HIS_AUDIT_DEPS="$(mktemp -d)"
export HIS_AUDIT_OUT="$(mktemp -d)"
npm install --prefix "$HIS_AUDIT_DEPS" acorn@8.19.0 acorn-walk@8.3.5 playwright@1.65.1
export NODE_PATH="$HIS_AUDIT_DEPS/node_modules"
export HIS_CHROME=/usr/bin/google-chrome
node docs/evidence/tools/parse.cjs
node docs/evidence/tools/smoke.cjs
node docs/evidence/tools/probes.cjs
~~~

Use a local Chrome executable at HIS_CHROME and allow the reference to load the source CDNs for visual comparison. Playwright's isolated contexts are disposable. The evidence tools write only the new scratch directory. Scripts exit nonzero on assertion/exception failure where assertions are applicable. True results in the focused probes confirm existing demo gaps.

The Acorn parser reads the full HTML and parses the main inline script. It enumerates registries and traverses helper calls for likely entity effects. The smaller SVG/HTML/CSS and boot stages are exercised in the browser. The [binding index](source-bindings.csv) complements AST call inventory to account for direct bound mutations and alternate dispatch. The [constant list index](source-lists.csv) contains excerpts. Use line coordinates for the exact definitions. The [calculation index](source-calculations.md) summarizes the source formulas and business decisions.
