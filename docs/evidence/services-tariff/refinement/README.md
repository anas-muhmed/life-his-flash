# Services & Tariff Master interface refinement

The catalogue has a dedicated compact heading with live facility totals, a category strip with a clear selection marker, and a single toolbar for search, filters and Add service. The table puts emphasis on service names and standard tariffs. It uses quiet separators, neutral classification chips, a sticky header, compact status switches and a labelled pencil button. Existing Administration breadcrumbs, modal helpers, Lucide icons and catalogue operations are reused.

| Chrome viewport at 100% zoom | Fully visible rows before | Fully visible rows after | Catalogue area before → after |
|---|---:|---:|---:|
| 1920 × 940 | 20 | 20 | 629 → 638 px |
| 1366 × 768 | 14 | 15 | 457 → 466 px |

Standard row height stayed at 31 CSS px. Both sizes had zero catalogue or document horizontal overflow. Classification chips fit their full labels. Long service and location values remain available on hover or keyboard focus. Under 950 px of catalogue width, the table scrolls horizontally within its own region and the header scrolls with the table.

Before and after [measurements](after-metrics.json) were taken on the live 4183 review build with the same synthetic Hospital A records, viewport and zoom. View the [desktop before](before-1920.png), [desktop after](after-1920.png), [laptop before](before-1366.png) and [laptop after](after-1366.png).

`npm run build` passed. `HIS_CATALOGUE_CAPTURE=after node scripts/capture-services-tariff.mjs` passed at both sizes. It checked density, overflow, chip fit, a sticky table header on scroll, keyboard category navigation, combined filters, Add service and opening and cancelling Edit. The [service browser workflow](service-workflow.txt) also passed create, edit, reload and status changes. The [Department browser workflow](department-workflow.txt) passed through the shared Administration page renderer.

The review is at [Services & Tariff Master](http://127.0.0.1:4183/reference-admin.html?master=Services+%26+Tariff+Master#admin). The working tree is on `milestone/finance-accounts` at `52d3967` with earlier in-progress work present.
