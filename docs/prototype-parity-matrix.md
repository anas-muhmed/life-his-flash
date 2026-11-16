# Prototype parity matrix

[OBSERVED] Chrome and the static parser agree on 311 ACT definitions. The source has 12 screens, 25 modals, seven drawers, 53 seed keys, 13 roles, 53 permission features and 78 explicit action permission mappings. Noop is a dispatcher sentinel.

Use the [filterable action matrix](prototype-action-parity.csv) for one row per handler, including persistence, API, authorization, concurrency and a named acceptance assertion. Proposed API paths are relative to /api/v1. Direct helper traversal includes lookups and both conditional branches. Dynamic scope, aliases and delegates require the companion effect column and the source. Static wiring is not evidence of browser execution. All later-slice API/DB parity is [UNVERIFIED]. Actual Slice 1 statuses are in the CSV and the [implementation record](implementation-progress.md).

| Class | Count |
|---|---:|
| Browser utility | 9 |
| UI / form state | 86 |
| UI / local read | 101 |
| Mock | 5 |
| Domain local mutation | 110 |

## Non-ACT parity

| Surface | [OBSERVED] | [PROPOSED] and acceptance |
|---|---|---|
| L906–950 dispatcher, key and hash | Click consults ACT_PERM. Keyboard, data-after and modal dispatch can call actions directly. Hash changes route. | Test independent server permission and record scope with every entry path. |
| Persistent data-bind inputs | Discharge summary, consult drafts and carts, IP settlement terms, scheduling values (L1899–1902, L2087–2103, L3018–3019, L4031–4033). | Typed PATCH on stable IDs with expected versions. Second session sees agreed edits. |
| Render and dynamic symbols | Some renders default or initialize state, including consult drafts, MAR and running-bill terms. | Read projections must have no domain side effects. Preserve focus, scrolling, patient context and modal routes. |
| Boot and cache | localStorage v14, swallowing load/save failures. Browser timer (L782–790, L4052–4063). | Fixture-only boot, authoritative server state, errors visible and server timestamps on consult. |

## Source indexes

- [Screen, modal and drawer registry](evidence/source-surface.csv), [binding sites](evidence/source-bindings.csv), [roles and grants](evidence/source-roles.csv).
- [Seed shape and fixture counts](evidence/source-seed.csv), [status literals](evidence/source-status-literals.csv), [constant lists](evidence/source-lists.csv), [preserved HTML](../reference/LIFE-HIS-Flash%20%289%29.html).

## Shell

| ACT | Source | Screen or feature | Behavior class |
|---|---|---|---|
| go | L943 | Navigation, search and demo identity | Browser utility |
| closeModal | L944 | Navigation, search and demo identity | UI / form state |
| closeDrawer | L945 | Navigation, search and demo identity | UI / form state |
| set | L946 | Navigation, search and demo identity | Browser utility |
| toggleSidebar | L947 | Navigation, search and demo identity | Browser utility |
| resetDemo | L948 | Navigation, search and demo identity | Browser utility |
| doReset | L949 | Navigation, search and demo identity | Browser utility |
| confirmOk | L950 | Navigation, search and demo identity | Browser utility |
| gsOpBill | L1141 | Navigation, search and demo identity | UI / local read |
| gsIpBill | L1142 | Navigation, search and demo identity | UI / local read |
| notif | L1143 | Navigation, search and demo identity | Mock |
| quickReg | L1144 | Navigation, search and demo identity | UI / local read |
| denied | L1211 | Navigation, search and demo identity | UI / form state |
| openSwitchUser | L1214 | Navigation, search and demo identity | UI / local read |
| switchUser | L1224–1228 | Navigation, search and demo identity | Browser utility |

## Dashboard

| ACT | Source | Screen or feature | Behavior class |
|---|---|---|---|
| qaAppt | L1326 | Executive Dashboard | UI / local read |
| qaAdmit | L1327 | Executive Dashboard | UI / local read |
| qaOpBill | L1328 | Executive Dashboard | UI / local read |
| qaAdvance | L1329 | Executive Dashboard | UI / local read |
| qaLab | L1330 | Executive Dashboard | UI / local read |
| qaIndent | L1331 | Executive Dashboard | UI / local read |

## OP

| ACT | Source | Screen or feature | Behavior class |
|---|---|---|---|
| regDeptChange | L1396 | OP Registration | UI / local read |
| abhaLink | L1397–1402 | OP Registration | Mock |
| registerPatient | L1403–1419 | OP Registration | Domain local mutation |
| regAnother | L1420 | OP Registration | UI / form state |
| regToBill | L1421–1426 | OP Registration | UI / local read |
| printToken | L1427–1431 | OP Registration | UI / local read |
| fakePrint | L1442 | OP Registration | Mock |
| apptReset | L1482 | OP Appointments | UI / form state |
| apptPickDoc | L1483 | OP Appointments | UI / form state |
| apptSelect | L1484 | OP Appointments | UI / form state |
| apptUnselect | L1485 | OP Appointments | UI / form state |
| toSched | L1486 | OP Appointments | UI / local read |
| apptBookSel | L1487–1493 | OP Appointments | Domain local mutation |
| apptOpen | L1494 | OP Appointments | UI / local read |
| apptCancel | L1500 | OP Appointments | Domain local mutation |
| apptCheckin | L1501–1506 | OP Appointments | Domain local mutation |
| avReset | L1533 | Doctor Availability | UI / form state |
| avBook | L1534 | Doctor Availability | UI / local read |
| avSched | L1535 | Doctor Availability | UI / local read |
| leaveOpen | L1536 | Doctor Availability | UI / local read |
| leaveSave | L1547–1553 | Doctor Availability | Domain local mutation |
| leaveRevoke | L1554–1558 | Doctor Availability | Domain local mutation |
| wiMode | L1649 | Walk-In | UI / form state |
| wiDept | L1650 | Walk-In | UI / form state |
| wiDocSel | L1651 | Walk-In | UI / form state |
| wiSess | L1652 | Walk-In | UI / form state |
| wiSlot | L1653 | Walk-In | UI / form state |
| wiPick | L1654 | Walk-In | UI / form state |
| wiPickFirst | L1655 | Walk-In | UI / local read |
| wiClear | L1656 | Walk-In | UI / form state |
| wiSave | L1657–1675 | Walk-In | Domain local mutation |
| wiSlip | L1676 | Walk-In | UI / local read |
| printSlip | L1689 | Walk-In | Browser utility |
| wiNext | L1690 | Walk-In | UI / form state |
| callNext | L1712 | Token Queue | Domain local mutation |
| callToken | L1713 | Token Queue | Domain local mutation |
| skipToken | L1714 | Token Queue | Domain local mutation |
| doneToken | L1715 | Token Queue | Domain local mutation |
| queueToWb | L1716 | Token Queue | UI / local read |

## IP

| ACT | Source | Screen or feature | Behavior class |
|---|---|---|---|
| admNew | L1737 | Admission | UI / form state |
| admPick | L1808 | Admission | UI / form state |
| admPickFirst | L1809 | Admission | UI / local read |
| admClearPt | L1810 | Admission | UI / form state |
| admNow | L1811 | Admission | UI / form state |
| admSponsorType | L1812 | Admission | UI / form state |
| admWardChange | L1813 | Admission | UI / form state |
| admDeptChange | L1814 | Admission | UI / local read |
| pickBed | L1815–1819 | Admission | UI / local read |
| admit | L1820–1843 | Admission | Domain local mutation |
| admToBill | L1844 | Admission | UI / local read |
| bedInfo | L1855 | Bed Board | UI / form state |
| bedReady | L1867 | Bed Board | Domain local mutation |
| bedClean | L1868 | Bed Board | Domain local mutation |
| admitHere | L1869 | Bed Board | UI / local read |
| transferBed | L1870 | Bed Board | UI / local read |
| doTransfer | L1875–1879 | Bed Board | Domain local mutation |
| toDischarge | L1885 | Inpatient Discharge | UI / local read |
| disCheck | L1909 | Inpatient Discharge | Domain local mutation |
| discharge | L1910–1915 | Inpatient Discharge | Domain local mutation |

## Workbench

| ACT | Source | Screen or feature | Behavior class |
|---|---|---|---|
| wbFeat | L1958 | Workbench feature selector | UI / form state |
| vPick | L1978 | Vital Signs Capture | UI / form state |
| vPain | L1979 | Vital Signs Capture | UI / form state |
| vCopyLast | L1980 | Vital Signs Capture | UI / local read |
| vSave | L1981–1991 | Vital Signs Capture | Domain local mutation |
| vConfig | L1992 | Vital Signs Capture | UI / local read |
| vpToggle | L1994 | Vital Signs Capture | Domain local mutation |
| wbApplyTpl | L2007 | OP Consultation / IP Consultation | Domain local mutation |
| wbReloadTpl | L2008 | OP Consultation / IP Consultation | Domain local mutation |
| wbHWide | L2015–2024 | OP Consultation / IP Consultation | UI / form state |
| wbQCol | L2038 | OP Consultation / IP Consultation | UI / form state |
| wbHCol | L2039 | OP Consultation / IP Consultation | UI / form state |
| wbHToggle | L2072 | OP Consultation / IP Consultation | UI / form state |
| wbHAll | L2073 | OP Consultation / IP Consultation | UI / local read |
| wbRepeatRx | L2074 | OP Consultation / IP Consultation | Domain local mutation |
| wbToVitals | L2121 | OP Consultation / IP Consultation | UI / form state |
| wbDraft | L2122 | OP Consultation / IP Consultation | Domain local mutation |
| wbDx | L2123 | OP Consultation / IP Consultation | Domain local mutation |
| wbAddOrd | L2124 | OP Consultation / IP Consultation | Domain local mutation |
| wbOrdFirst | L2125 | OP Consultation / IP Consultation | UI / local read |
| wbToggleOrd | L2126 | OP Consultation / IP Consultation | Domain local mutation |
| wbDelOrd | L2127 | OP Consultation / IP Consultation | Domain local mutation |
| wbAddMed | L2128 | OP Consultation / IP Consultation | Domain local mutation |
| wbTemplate | L2129 | OP Consultation / IP Consultation | Domain local mutation |
| wbRx | L2130 | OP Consultation / IP Consultation | Domain local mutation |
| wbRxDel | L2131 | OP Consultation / IP Consultation | Domain local mutation |
| wbAdmitToggle | L2132 | OP Consultation / IP Consultation | Domain local mutation |
| wbQView | L2161 | OP Consultation | UI / form state |
| wbDoctorChange | L2162 | OP Consultation | UI / local read |
| wbPick | L2163 | OP Consultation | UI / form state |
| wbStart | L2164–2168 | OP Consultation | Domain local mutation |
| wbEnd | L2169 | OP Consultation | Domain local mutation |
| wbSubmitOP | L2186–2204 | OP Consultation | Domain local mutation |
| wbSubmitIP | L2217–2229 | IP Consultation | Domain local mutation |
| osApply | L2267 | Order Set | Domain local mutation |
| osDel | L2268 | Order Set | UI / local read |
| osDelOk | L2269 | Order Set | Domain local mutation |
| osNew | L2270 | Order Set | UI / local read |
| osEdit | L2271 | Order Set | UI / local read |
| osDeptChange | L2290 | Order Set | UI / local read |
| osAddSvc | L2291 | Order Set | UI / form state |
| osAddMed | L2292 | Order Set | UI / local read |
| osDelSvc | L2293 | Order Set | UI / form state |
| osDelMed | L2294 | Order Set | UI / form state |
| osSave | L2295–2306 | Order Set | Domain local mutation |

## Nursing

| ACT | Source | Screen or feature | Behavior class |
|---|---|---|---|
| nwOsNew | L2374–2378 | Nursing Workbench | UI / local read |
| nwAddSvc | L2382 | Nursing Workbench | UI / form state |
| nwTogSvc | L2383 | Nursing Workbench | UI / form state |
| nwDelSvc | L2384 | Nursing Workbench | UI / form state |
| nwAddMed | L2385 | Nursing Workbench | UI / local read |
| nwDelMed | L2386 | Nursing Workbench | UI / form state |
| nwClear | L2387 | Nursing Workbench | UI / local read |
| nwDone | L2388 | Nursing Workbench | Domain local mutation |
| nwVitals | L2389 | Nursing Workbench | UI / local read |
| nwSaveNote | L2405 | Nursing Workbench | Domain local mutation |
| nwSubmitSvc | L2413 | Nursing Workbench | Domain local mutation |
| nwSubmitMed | L2414 | Nursing Workbench | Domain local mutation |
| nwSubmitAll | L2415 | Nursing Workbench | Domain local mutation |
| nwBtWard | L2701 | Bed Transfer | UI / form state |
| nwBtBed | L2702 | Bed Transfer | UI / form state |
| nwBtOpen | L2703 | Bed Transfer | UI / local read |
| nwToWb | L2704 | Nursing Station | UI / form state |
| nwQuickNote | L2705 | Nursing Station | Domain local mutation |
| btSave | L2706–2714 | Bed Transfer | Domain local mutation |
| btConfirm | L2727–2737 | Bed Transfer | Domain local mutation |
| btCancel | L2738 | Bed Transfer | Domain local mutation |
| marTog | L2752 | MAR / Nursing Workbench | Domain local mutation |

## Workbench / Nursing

| ACT | Source | Screen or feature | Behavior class |
|---|---|---|---|
| ospTog | L2485 | Order Set picker | UI / local read |
| ospFirst | L2486 | Order Set picker | UI / form state |
| ospClear | L2487 | Order Set picker | UI / form state |
| ospItem | L2488 | Order Set picker | UI / form state |
| ospAll | L2489 | Order Set picker | UI / form state |
| ospDaysAll | L2490 | Order Set picker | UI / form state |
| ospAdd | L2509–2517 | Order Set picker | Domain local mutation |
| prevOpen | L2564 | Previous Orders | UI / local read |
| pvSel | L2603 | Previous Orders | UI / form state |
| pvSelOrder | L2604 | Previous Orders | UI / local read |
| pvCol | L2605 | Previous Orders | UI / form state |
| pvColAll | L2606 | Previous Orders | UI / local read |
| pvClear | L2607 | Previous Orders | UI / form state |
| prevRepeat | L2610–2616 | Previous Orders | UI / local read |
| pvRepDel | L2628 | Previous Orders | UI / form state |
| prevRepeatOk | L2629–2635 | Previous Orders | Domain local mutation |

## OP Billing

| ACT | Source | Screen or feature | Behavior class |
|---|---|---|---|
| opbPick | L2845 | Direct OP Billing | UI / local read |
| opbPickFirst | L2846 | Direct OP Billing | UI / local read |
| opbClearPt | L2847 | Direct OP Billing | UI / form state |
| opbOpenPick | L2848 | Direct OP Billing | UI / form state |
| opbClosePick | L2849 | Direct OP Billing | UI / form state |
| opbAdd | L2850–2855 | Direct OP Billing | UI / form state |
| opbAddFirst | L2856 | Direct OP Billing | UI / local read |
| opbDel | L2857 | Direct OP Billing | UI / form state |
| opbFill | L2858 | Direct OP Billing | UI / local read |
| opbClearPay | L2859 | Direct OP Billing | UI / form state |
| opbNew | L2860 | Direct OP Billing | UI / form state |
| opbScrollBills | L2861 | Direct OP Billing | UI / form state |
| opbHold | L2862 | Direct OP Billing | Mock |
| toTariff | L2863 | Direct OP Billing | UI / local read |
| opbPreview | L2870 | Direct OP Billing | UI / local read |
| opbGenerate | L2871–2883 | Direct OP Billing | Domain local mutation |
| opbReprint | L2884 | Direct OP Billing | UI / local read |
| opbAfterNew | L2900 | Direct OP Billing | UI / form state |
| copyReceipt | L2901–2905 | Direct OP Billing | Browser utility |
| opbDetach | L2911 | Doctor Ordered Pending Services | UI / form state |
| opbLoadOrder | L2921–2926 | Doctor Ordered Pending Services | UI / local read |
| rfPick | L2951 | Bill Cancellation / Refund | UI / form state |
| rfLine | L2952 | Bill Cancellation / Refund | UI / form state |
| rfProcess | L2953–2962 | Bill Cancellation / Refund | Domain local mutation |

## IP Billing

| ACT | Source | Screen or feature | Behavior class |
|---|---|---|---|
| ipDiscType | L3029 | IP Running Bill & Settlement | Domain local mutation |
| preAuthApprove | L3030 | IP Running Bill & Settlement | Domain local mutation |
| ipDelLine | L3031 | IP Running Bill & Settlement | UI / local read |
| ipDoDel | L3032 | IP Running Bill & Settlement | Domain local mutation |
| openAdvance | L3034 | IP Running Bill & Settlement | UI / local read |
| saveAdvance | L3045–3050 | IP Running Bill & Settlement | Domain local mutation |
| openCharge | L3052 | IP Running Bill & Settlement | UI / local read |
| saveCharge | L3065–3070 | IP Running Bill & Settlement | Domain local mutation |
| ipInterim | L3072 | IP Running Bill & Settlement | UI / local read |
| ipFinal | L3073 | IP Running Bill & Settlement | UI / local read |
| ipDoInterim | L3085 | IP Running Bill & Settlement | Domain local mutation |
| ipDoFinal | L3086–3092 | IP Running Bill & Settlement | Domain local mutation |

## LIS

| ACT | Source | Screen or feature | Behavior class |
|---|---|---|---|
| labNext | L3111–3116 | Sample Worklist & Results | Domain local mutation |
| labOpen | L3117 | Sample Worklist & Results | UI / local read |
| labSave | L3128 | Sample Worklist & Results | Domain local mutation |
| labValidate | L3129–3135 | Sample Worklist & Results | Domain local mutation |
| labScan | L3136 | Sample Worklist & Results | Domain local mutation |
| labNew | L3137 | Sample Worklist & Results | UI / local read |
| labCreate | L3139 | Sample Worklist & Results | Domain local mutation |

## Pharmacy

| ACT | Source | Screen or feature | Behavior class |
|---|---|---|---|
| phStockRpt | L3155 | OP Dispensing Queue / IP Dispensing Queue | UI / local read |
| phDispense | L3193–3203 | OP Dispensing Queue / IP Dispensing Queue | Domain local mutation |
| wAdd | L3223 | Issue on Demand | UI / form state |
| wDel | L3224 | Issue on Demand | UI / form state |
| wSave | L3225–3232 | Issue on Demand | Domain local mutation |
| indSel | L3245 | Pharmacy Stock Request | UI / form state |
| indSelAll | L3246 | Pharmacy Stock Request | UI / local read |
| indRaise | L3247–3253 | Pharmacy Stock Request | Domain local mutation |
| retPick | L3268 | Dispensed Item Return | UI / form state |
| retProcess | L3269–3277 | Dispensed Item Return | Domain local mutation |

## Purchase

| ACT | Source | Screen or feature | Behavior class |
|---|---|---|---|
| grnOpen | L3319 | GRN list | UI / local read |
| toVendorMaster | L3328 | Purchase → Vendor Master | UI / local read |
| poApprove | L3337 | PO list / Create | Domain local mutation |
| poReject | L3338 | PO list / Create | Domain local mutation |
| poSubmitDraft | L3339 | PO list / Create | Domain local mutation |
| poView | L3340 | PO list / Create | UI / local read |
| poToGrn | L3341 | PO list / Create | UI / local read |
| poItemChange | L3372 | PO list / Create | UI / local read |
| poAddLine | L3373 | PO list / Create | UI / local read |
| poDelLine | L3374 | PO list / Create | UI / form state |
| poSubmit | L3386 | PO list / Create | Domain local mutation |
| poSaveDraft | L3387 | PO list / Create | Domain local mutation |
| rolSel | L3401 | PO Creation with ROL | UI / form state |
| rolAll | L3402 | PO Creation with ROL | UI / local read |
| rolConvert | L3403–3409 | PO Creation with ROL | Domain local mutation |
| grnMode | L3439 | Direct GRN & Convert PO to GRN | UI / local read |
| grnPoChange | L3440 | Direct GRN & Convert PO to GRN | UI / local read |
| grnAdd | L3441 | Direct GRN & Convert PO to GRN | UI / local read |
| grnItem | L3442 | Direct GRN & Convert PO to GRN | UI / local read |
| grnDel | L3443 | Direct GRN & Convert PO to GRN | UI / form state |
| grnSave | L3444–3455 | Direct GRN & Convert PO to GRN | Domain local mutation |
| prSave | L3473–3487 | Purchase Return | Domain local mutation |

## Inventory

| ACT | Source | Screen or feature | Behavior class |
|---|---|---|---|
| invOpen | L3522 | Launcher / inventory masters | UI / form state |
| invHome | L3523 | Launcher / inventory masters | UI / form state |
| imAdd | L3548 | Launcher / inventory masters | UI / local read |
| imEdit | L3549 | Launcher / inventory masters | UI / local read |
| imToggle | L3550 | Launcher / inventory masters | Domain local mutation |
| imSave | L3558–3569 | Launcher / inventory masters | Domain local mutation |
| opnAdd | L3580 | Opening Stock Entry | UI / local read |
| opnDel | L3581 | Opening Stock Entry | UI / form state |
| opnItem | L3582 | Opening Stock Entry | UI / local read |
| opnSave | L3583–3590 | Opening Stock Entry | Domain local mutation |
| adjNew | L3606 | Inventory Adjustment | UI / local read |
| adjCancel | L3607 | Inventory Adjustment | UI / form state |
| adjStore | L3608 | Inventory Adjustment | UI / local read |
| adjAdd | L3609 | Inventory Adjustment | UI / local read |
| adjAdd5 | L3610 | Inventory Adjustment | UI / local read |
| adjDel | L3611 | Inventory Adjustment | UI / form state |
| adjDir | L3612 | Inventory Adjustment | UI / form state |
| adjItem | L3613 | Inventory Adjustment | UI / local read |
| adjBatch | L3614 | Inventory Adjustment | UI / local read |
| adjSave | L3615–3622 | Inventory Adjustment | Domain local mutation |
| adjView | L3623 | Inventory Adjustment | UI / local read |
| rqAdd | L3636 | Stock Request | UI / form state |
| rqDel | L3637 | Stock Request | UI / form state |
| rqSave | L3638 | Stock Request | Domain local mutation |
| issReject | L3648 | Stock Issue | Domain local mutation |
| issSave | L3649–3655 | Stock Issue | Domain local mutation |
| rcpSave | L3660 | Stock Receipt | Domain local mutation |
| invRetSave | L3669 | Stock Return | Domain local mutation |
| rptBatches | L3680 | Item Current Stock Report | UI / local read |

## Admin

| ACT | Source | Screen or feature | Behavior class |
|---|---|---|---|
| admTabChange | L3752 | Administration masters / audit / settings | UI / form state |
| openAudit | L3753 | Audit log | UI / local read |
| mAdd | L3771 | Administration masters / audit / settings | UI / local read |
| mEdit | L3772 | Administration masters / audit / settings | UI / local read |
| mToggle | L3773–3779 | Administration masters / audit / settings | Domain local mutation |
| svcDeptChange | L3780 | Administration masters / audit / settings | UI / local read |
| mSave | L3799–3815 | Administration masters / audit / settings | Domain local mutation |
| bulkTariff | L3816 | Services & Tariff Master | UI / local read |
| bulkApply | L3823 | Services & Tariff Master | Domain local mutation |
| hospSettings | L3824 | Hospital settings | UI / local read |
| settingsSave | L3826 | Hospital settings | Mock |
| rmCell | L3860 | Role Master & Employee Role Map | Domain local mutation |
| rmFeat | L3861 | Role Master & Employee Role Map | Domain local mutation |
| rmMod | L3862 | Role Master & Employee Role Map | Domain local mutation |
| rmModAll | L3863 | Role Master & Employee Role Map | Domain local mutation |
| rmDelRole | L3864 | Role Master & Employee Role Map | Domain local mutation |
| roleNew | L3865 | Role Master & Employee Role Map | UI / local read |
| roleSave | L3867 | Role Master & Employee Role Map | Domain local mutation |
| ermRole | L3891 | Role Master & Employee Role Map | UI / form state |
| ermWard | L3892 | Role Master & Employee Role Map | UI / form state |
| ermStore | L3893 | Role Master & Employee Role Map | UI / form state |
| ermReset | L3894 | Role Master & Employee Role Map | UI / form state |
| ermSave | L3895 | Role Master & Employee Role Map | Domain local mutation |
| vtAdd | L3906 | Visit Type Master | UI / local read |
| vtEdit | L3907 | Visit Type Master | UI / local read |
| vtToggle | L3908 | Visit Type Master | Domain local mutation |
| vtSave | L3910 | Visit Type Master | Domain local mutation |
| fuSave | L3928 | Follow-up Duration Config | Domain local mutation |
| ctOpen | L3938 | Consultation Charge / Services & Tariff Master | UI / local read |
| ctCell | L3950 | Consultation Charge / Services & Tariff Master | UI / form state |
| ctSave | L3951–3957 | Consultation Charge / Services & Tariff Master | Domain local mutation |
| soapNew | L3980 | SOAP Master | UI / local read |
| soapEdit | L3981 | SOAP Master | UI / local read |
| soapSave | L3983–3990 | SOAP Master | Domain local mutation |
| soapDefault | L3991 | SOAP Master | Domain local mutation |
| soapActive | L3992 | SOAP Master | Domain local mutation |
| soapMove | L3993 | SOAP Master | Domain local mutation |
| schCreate | L4041 | OPD Scheduling Master | Domain local mutation |
| schDay | L4042 | OPD Scheduling Master | Domain local mutation |
| schEve | L4043 | OPD Scheduling Master | Domain local mutation |
| schSlot | L4044 | OPD Scheduling Master | Domain local mutation |
| schLeaveAdd | L4045 | OPD Scheduling Master | Domain local mutation |
| schLeaveDel | L4046 | OPD Scheduling Master | Domain local mutation |
| schToAppt | L4047 | OPD Scheduling Master | UI / local read |
