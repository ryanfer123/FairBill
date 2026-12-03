# India pilot sources

Parel tariff rechecked 1 December 2026. FairBill compares selected Tata Memorial Parel charges, including surgery, theatre, anesthesia and other procedure fees, and checks specific New India Mediclaim clauses. Automatic price lookup starts after the patient confirms the case documents.

## Automatic price lookup

The lookup checks the official public PDFs against verified file hashes before using their rates. It matches supported Parel codes when the campus, billing category, service date and quantity agree. It also checks nine precisely identified single-ingredient formulations against [NPPA’s S.O. 1575(E)](https://nppa.gov.in/storage/uploads/tender/0fd8be342c35d5a46a13b281cadc5e4f.pdf#page=30), including the four atorvastatin tablet strengths listed on [page 33](https://nppa.gov.in/storage/uploads/tender/0fd8be342c35d5a46a13b281cadc5e4f.pdf#page=33) for service dates from 1 April through 1 December 2026. An explicitly counted pack or strip is converted to its tablet or capsule count before comparing prices. The notification gives a ceiling before applicable GST. The comparison is separate from the printed pack MRP and the amount owed.

If the Parel PDF cannot be downloaded, FairBill may use the previously verified tariff for the dates already checked, through 1 December 2026. The result shows that verification date. If the live PDF returns different bytes, the app does not apply the snapshot.

If an official rate cannot be matched, FairBill checks confirmed Parel estimates for a matching campus, service date, charge code and description with one clearly stated unit price. For an unmatched charge, the app offers the applicable quote or pack-label form. The public requests contain only fixed source URLs. Matching and arithmetic happen in FairBill.

| Review | Official source | Match before showing a finding |
| --- | --- | --- |
| Tata Memorial Hospital, Parel, Mumbai | [Tata Memorial Centre Schedule of Charges](https://tmc.gov.in/schedule-of-charges) and [published tariff PDF](https://tmc.gov.in/assets/PDF/SoC.pdf), printed version 6 dated 1 November 2026 | Match campus, service date, category, service code, rate unit and quantity. Identify the edition by the printed footer. The downloadable PDF's metadata title names an earlier version. |
| CGHS package comparison | [Delhi Directorate General of Health Services index](https://dgehs.delhi.gov.in/dghs/cghs-approved-rates-treatment-and-investigative-procedures) and [revised CGHS rates](https://dgehs.delhi.gov.in/sites/default/files/inline-files/cghs_rate.pdf) | Confirm CGHS applies to the case. Match the version effective on the treatment date, city tier, accreditation, ward entitlement and package inclusions. Label the result as a CGHS package comparison. |
| Separately itemised medicines | The matching medicine's printed pack label and [NPPA Pharma Sahi Daam](https://nppa.gov.in/en/pharma_sahi_daam) | Compare the patient's confirmed unit quantity with the printed price for the same brand, strength, form and pack. Pharma Sahi Daam is linked for lookup. The numbers entered from the pack are a patient-confirmed reference. |
| Written hospital quote | The same campus's written estimate, added to the case as a service record | Available to all 26 directory campuses. Match the service, billing unit, ward or category, dates, and inclusions. FairBill checks that the entered unit price appears on the selected line and links both document lines to the comparison. |
| New India Assurance | [New India Mediclaim policy wording](https://www.newindia.co.in/assets/docs/know-more/health/new-india-mediclaim-policy/Policy%20Clause%20New%20India%20mediclaim%20%20.pdf), UIN `NIAHLIP25040V082425`, and [policy wording for UIN NIAHLIP25040V102425](https://www.newindia.co.in/assets/docs/know-more/health/new-india-mediclaim-policy/PolicyClause_%20NewIndiaMediclaimPolicy.pdf) | Match the UIN, coverage dates, issued schedule and endorsements. Compare with the insurer or third-party administrator's itemised settlement advice. Cite the applicable clause and the document line supporting the amount. |
| Tata Memorial financial assistance | [Tata Memorial patient booklet, section 14.2](https://tmc.gov.in/event/upload/12112025_5/TMH_Brochure_%20patient%20booklet.pdf) | Route potentially eligible patients to the hospital's Medical Social Work department for a means assessment. Show the steps and requirements described by the hospital. The hospital determines the category. |

For example, code `B001` in the published Tata Memorial tariff gives a daily room and bed charge of ₹420 for category `C` and ₹4,200 for category `B`. On a bill categorised as `C`, the app needs the number of billed days and the applicable edition before it can check the amount. [Tariff PDF, page 1](https://tmc.gov.in/assets/PDF/SoC.pdf#page=1)

The exact selected surgery and procedure codes cite pages 36 or 39. A blank category or unverified date produces no comparison. Fees for surgery, theatre time and anesthesia are separate entries. The comparison covers the individual coded charge. [Anesthesia and procedures, page 36](https://tmc.gov.in/assets/PDF/SoC.pdf#page=36) · [Theatre and surgery, page 39](https://tmc.gov.in/assets/PDF/SoC.pdf#page=39)

The verified Parel source PDF has SHA-256 `83028899fe6d37df98ea0931375671d680a2d1309c9801ce5d7f9008098a84ad`. The printed footer identifies the tariff edition and date.

The insurer's [blank health claim form](https://www.newindia.co.in/cms/24b38b03-6b17-42e8-b047-43c7784c6528/Claim_Form.pdf?guest=true) provides a layout reference. Validation on real documents needs at least one consented, de-identified itemised bill with its matching insurer or TPA settlement advice. The official sources reviewed here supplied neither a paired example nor permission to use patient documents.

## Pilot validation

In a hosted case, confirm the bill, then open **Check prices**. The Parel review covers 1 November through 1 December 2026 and requires an explicit billed unit rate. Choose the printed category and confirm that the schedule applies to the entire billed span. Recheck the published edition before advancing the supported date range.

For other campuses, choose **Hospital quote**, add the written estimate, and confirm its source text. Select a confirmed bill line, the quote page and line, and the unit price. Official links include the [ACTREC schedule index](https://actrec.gov.in/schedule-charges), the [AIIMS charges index](https://aiims.edu/index.php/en/component/content/article?id=309) and [RGGGH pay ward information](https://mmc.tn.gov.in/en/teaching-hospitals/rgggh/pay-wards/). Confirm that a document is current and applies to the treatment location. Only the selected Parel codes use built-in published prices.

The policy review requires a confirmed invoice, issued policy and corresponding settlement advice. It matches the selected UIN to the policy text and points to clause 3.2 for room-related deductions. Assistance guidance follows the category shown on the Tata Memorial bill and directs the patient to the hospital. Reference differences are shown separately from the calculated scenario. The review does not issue eligibility decisions, calculate insurance reimbursement or persist new case data.

The API tests use synthetic invoice, policy and settlement records, including a generated itemised PDF. They cover paise arithmetic, date limits, incorrect editions, wrong policy versions, stale revisions and case ownership. Synthetic results do not establish OCR accuracy or savings on patient documents.

## Advanced billing checks

- **Final insurance settlement.** FairBill keeps the claimed, admitted and disallowed amounts on each supported itemised row. After confirmation, it checks `claimed - admitted = disallowed` and links a mismatch to the exact statement line. Unreconciled lines withhold the aggregate insurance deduction until reviewed. The issued policy wording is needed to assess a room-rent limit, co-pay or exclusion. [IRDAI health insurance product documents](https://irdai.gov.in/health-insurance-products)
- **Package inclusions under PM-JAY.** A future check needs the approved package code, applicable state and edition, hospital and treatment span. Match the separately billed line to the package’s inclusion list and check documented add-ons before flagging a possible overlap. [NHA Health Benefit Package manual](https://nha.gov.in/img/resources/HBP-2.2-manual.pdf#page=8)
- **Medicine and device charges.** Keep the applicable notification and effective date. Match formulation, strength, unit and pack count for medicines, or the relevant specification for a device ceiling. Distinguish the printed retail price from a notified ceiling before applicable taxes. [NPPA price regulation and disclosure](https://nppa.gov.in/en/proactivedisclosure)

## Live hospital assistance pages

The lookup supports three hospital locations that can be checked directly over HTTPS.

| Hospital | Official source | Section |
| --- | --- | --- |
| AIIMS New Delhi, R.P. Centre | [Patient Welfare Services](https://aiims.edu/index.php/en/2023-07-19-08-55-03) | Exemption of Hospital Levy charges for BPL and Indigent patients |
| MPMMCC, Varanasi | [Medical Social Services](https://mpmmcc.tmc.gov.in/departments/medical-social-works) | The services provided by the department include |
| ACTREC, Navi Mumbai | [Out Patient Procedure](https://actrec.gov.in/out-patient-procedure) | General patients |

In a case, open **Help with paying**, choose the hospital and campus, and tap **Check official page**. The assistant’s assistance goal opens the same screen. The lookup does not need an uploaded or confirmed bill. The Parel booklet and bill-category guidance remain available separately.

FairBill checks the registered HTTPS page at the time of the request and shows an excerpt only when the reviewed wording and its surrounding context still match. The check timestamp records the read attempt. It does not establish an eligibility or coverage date. A changed page is marked stale and its old excerpt is withheld. A failed request or unsupported hospital is shown separately. The hospital determines eligibility.

The authenticated API accepts only a case revision and a selected catalog ID. The public hospital request carries neither case data nor FairBill credentials. Hospital requests are limited to registered URLs and approved redirects with public, pinned destination addresses, TLS certificate checks, an eight-second deadline, and a 512 KiB uncompressed HTML limit. FairBill checks HTML text, skips explicitly hidden elements, and never executes scripts or fetches assets or page links. PDF and JavaScript-only sources remain outside live lookup.


## Comparing the patient balance

When one confirmed final cashless invoice and one confirmed final insurer or TPA advice contain the same printed bill number and explicitly state the patient balance in rupees, FairBill compares those two source lines. When an advance or deposit is mentioned, both balances must be explicitly on the after-deposit basis. The app places a difference under **Insurance review** with the source page and line from each document. The difference stays outside the conditional billing total.

Generic net payable, insurer-approved amounts, reimbursement, provisional advice and ambiguous references do not establish a comparable patient balance. Indian insurers describe cashless and reimbursement as different payment flows. [New India Assurance health claim guide](https://www.newindia.co.in/health-claim-info)

## Before booking a test

**Compare test prices** on the Android home screen searches a dated catalogue kept on the phone. The initial set contains CBC city prices for all five supported cities and selected Mumbai outpatient tests. The search never sends a patient query or location to a provider. Opening a source opens the publisher’s public page.

The first catalogue was checked on 2 December 2026. The app stops showing saved amounts after 31 December 2026 until a refreshed catalogue is bundled. Keep outpatient tariffs and online or home-collection prices labelled separately. A shared test name does not guarantee matching components, collection fees or eligibility.

- [HNCII diagnostic charges](https://hncii.org/room-tariff) supplies the Mumbai OPD column. The separately listed MCGM category is excluded.
- [Apollo Diagnostics city table](https://apollodiagnostics.in/tests/complete-blood-count-cbc) supplies CBC rates for Delhi, Mumbai, Bangalore, Chennai and Hyderabad. The general page headline price is excluded.
- Dr Lal PathLabs supplies the independent listings for [Mumbai CBC](https://www.lalpathlabs.com/test/pathology/complete-blood-count/mumbai), [Hyderabad CBC](https://www.lalpathlabs.com/test/pathology/complete-blood-count/hyderabad) and [Mumbai HbA1c](https://www.lalpathlabs.com/test/pathology/hba1c/mumbai).


### Additional assistance sources

- [NIMHANS patient welfare schemes](https://www.nimhans.ac.in/welfare-schemes) describes levy exemptions in its welfare guidance. The next step is a Patient Welfare assessment for the exact charges.
- [Rajiv Gandhi Government General Hospital insurance guidance](https://mmc.tn.gov.in/en/teaching-hospitals/rgggh/insurance/) describes CMCHIS cashless treatment at empanelled hospitals. Treat eligibility and the exact campus and package as questions for the scheme desk.
- The candidate backend verified the wording on both sites. On a hosted backend without those entries, FairBill labels live verification as unavailable and links the official page. The hospital or scheme decides eligibility.
