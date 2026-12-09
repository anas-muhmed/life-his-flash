# Prototype decisions

The review reference is `reference/LIFE-HIS-Flash (18).html`. The reference illustrates the product, including workflows that are still pending. Use the running app and [current state](CURRENT_STATE.md) to check which workflows are connected to the backend.

| Area | Approved behavior to preserve |
|---|---|
| Administration Group Master and Services & Tariff | Both use the shared category filter. Categories occupy a separate row above search, other filters, and actions. Group Master keeps per-category counts. |
| Administration Group Master | The left hierarchy sidebar was removed. Keep the OP and IP discount mapping fields. |
| Department Master | The form uses the compact mapping editor and omits the Clinical / Non-Clinical cards. Sample stores are for preview until the real catalogue is available. |
| Dashboard | Show live values backed by application data. Prototype figures for occupancy, revenue, and lab reports are illustrative. |
| Company Super Admin | Company operator access remains separate from hospital staff access. |
| Items marked Later or Preview | These labels describe incomplete integration. Check the current state before changing the label or connecting the workflow. |
| Services & Tariff workspace | A continuous form holds shared service fields and facility-specific drafts. Tariff Group Master is an Administration entry. The catalogue keeps Bulk tariff revision as a labelled demonstration. |
| Services & Tariff comparison | Show branch operations beside branch pricing. Configure prices and Compare branches share the branch workspace. Compare only explicitly linked tariff groups and show unlinked groups separately. |
