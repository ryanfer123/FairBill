# FairBill feature rollout

## 1.0.0 India release checkpoints

Complete each checkpoint on the owner's Samsung before starting the next. Keep test accounts and fictional documents separate from patient accounts.

| Order | Checkpoint | FairBill baseline and release work |
| --- | --- | --- |
| 1 | Indian invoice intake and confirmation | The existing photo, PDF and paste paths now recognise supported item tables with a printed net charge. Confirm the amount and its source before using it in a review. |
| 2 | Evidence checks and insurer reconciliation | Expand the existing arithmetic, repeat-charge, service-not-received, missing-itemisation and quantity checks against Indian evidence. Verify TPA settlement layouts, deduction categories and evidence that changes a finding. |
| 3 | Hospital prices and financial assistance | Expand verified campus, room class and scheme sources alongside the existing assistance lookup. Check effective dates, quoted evidence and what the source actually covers. |
| 4 | Case assistant, drafts and follow-up | Extend the evidence-based assistant so it can choose a relevant next check, show why its plan changed, request missing evidence and prepare an approved next action. Verify case history and outcomes, PDF redaction and shared-link expiry and revocation. |
| 5 | Patient-approved email and call advocate | The app can hand the approved action to the device. Live automated delivery needs approved senders, callers, provider credentials and controlled destinations. Verify identity handoff, consent withdrawal, delivery receipts and call outcomes before production. |
| 6 | Public release | Verify guest transfer, Android and web patient flows, accessibility, privacy, release signing and distribution. Decide separately whether to introduce verified-savings fees or employer pilots. |

The parity checklist follows the [BetterBill workflow and implementation notes](https://github.com/matmanna/betterbill#how-it-works). Indian scheme and hospital sources need their own applicability checks.

### Checkpoint 1 source and coverage

The [CBIC tax invoice fields](https://cbic-gst.gov.in/gst-invoice-rules.html) distinguish gross value, discounts, taxable value and tax amounts. [ACTREC inpatient guidance](https://actrec.gov.in/in-patient-procedure) describes how admission deposits are adjusted at final billing. The [ESIC consolidated claim format](https://esic.gov.in/attachments/sstfile/89327735819ebb882703f441bd59b3a2.pdf) shows why billed and admitted amounts need separate treatment when adding insurer and scheme support.

The parser uses the explicitly labelled net amount for supported adjusted rows, retains the extracted source and leaves the comparable unit rate blank. It keeps a printed bill total distinct from deposits and the balance due. A table whose final charge column is ambiguous requires manual review. It makes no tax eligibility determination. The regression inputs are fictional and use the existing device OCR and server Tesseract pipeline. No model training or external document-processing service is required.

Run `cd server && python -m pytest -q tests/test_documents_v1.py` with Tesseract installed for the image cases. The fixture renders the same fictional adjusted bill as an independently positioned PDF table, a raster image, and tabular text. On the Samsung, run the patient flow from an isolated test account, compare extracted rows and the printed bill total with the source, confirm and run the review. Check an unrecognised format for manual-review guidance. The packaged Android app, physical paper capture and hosted staging are separate release checks.

Verified on the Samsung SM-S942B in Chrome against the isolated API. PDF and image uploads showed and confirmed ₹1,23,449.75 and ₹380.25, kept ₹1,23,830.00 as the bill total, and produced no reconciliation questions for the correctly totaled fixture. The ambiguous PDF prompted a source review and offered no prefilled charge to confirm. Authentication was a local typed-code test. The installed FairBill app still needs a native retest against the candidate API before checkpoint 2.

The intake-only production build is [664eb63](https://github.com/ryanfer123/FairBill/commit/664eb63d44c37d85fb0827db836275212ec7b254), based on the previous live API revision. All 96 backend tests on that branch passed. Hosted health returned 200, continued to advertise only India review and returned 401 for unauthenticated case access. The installed Android app (0.2.5) imported one approved fictional PDF on the Samsung, displayed both charges and the bill total, and showed the printed discount in the linked source. Confirmation and investigation completed without false billing questions. Physical camera capture was outside this test.

### Checkpoint 2 settlement advice

The [ESIC consolidated claim format](https://esic.gov.in/attachments/tenderfile/968bb79a3708ff8770be4bcf9df8ff34.pdf) separates claimed and entitled amounts. [New India Assurance's claims guide](https://www.newindia.co.in/health-claim-info) distinguishes cashless pre-authorisation from settlement. The fictional fixture uses an explicit final advice heading and separately labelled claimed, admitted and disallowed amounts.

In the app, use **Review → Insurance review → Add settlement advice**. On supported layouts, FairBill imports a printed deduction when the three rupee amounts on the row reconcile. Provisional paperwork, totals and uncertain currency stay out of the automatic check. Confirm the document against the source before rerunning. The deduction is separate from the hospital bill total, and a cited clause remains subject to applicability review.

The [settlement-only production build](https://github.com/ryanfer123/FairBill/commit/e1d435379c65f166995658e544987a3279a0583e) passed 101 backend tests before deployment. The same signed Android package was updated in place on the Samsung. The redesigned review showed a single invoice total and its linked source in Light and Dark. In the approved fictional case, the app imported and confirmed a ₹1,200 deduction from the final advice, opened its source and rechecked the case with the ₹1,23,830 hospital total unchanged. The matching policy-clause transition was verified by the local API test.

### Checkpoint 3 hospital prices and assistance

FairBill now covers five verified Parel tariff codes and three live hospital assistance pages. See [India pilot sources](india-pilot-sources.md) for applicable categories, supported dates and the hospital references. FairBill requires a confirmed unit price for tariff comparisons and skips net lines when the gross unit charge is unclear.

Samsung Chrome, using an isolated test API, checked the exact tariff amounts for fictional B001 and A003 lines, verified excerpts directly from all three hospitals, and exercised the unlisted hospital fallback. The [hosted source build](https://github.com/ryanfer123/FairBill/commit/122ad873aacbb284c3b5d4a0573efae481987d8e) passed 123 backend tests and is [live on Render](https://dashboard.render.com/web/srv-dc2o9us0916s73an3vr0/deploys/dep-dc6nuc4ipgvc73di5d50). Health returned HTTP 200 with India review and policy lookup enabled. Unauthenticated case access returned HTTP 401. The installed app on the Samsung retrieved verified excerpts for ACTREC, AIIMS R.P. Centre and MPMMCC from the hosted API. An unlisted hospital returned general guidance without attributing it to a hospital policy.

Hospital policy checks now continue when patients leave the assistance sheet during the current app session. Review and the case assistant reopen the selected campus. A check is tied to the signed-in account and case revision, and patients can cancel it. Simple view shows the outcome and official link. Advanced view includes the verified quote and section. When several source checks are available, the existing on-device model can prioritize the hospital action from the available tool IDs. The backend still verifies the published text.

### Checkpoint 4 assistant and follow-ups

The assistant resumes the last selected case goal on the same device and account after the app restarts. It stores only the goal type, case ID and evidence revision. For insurer questions, it requests final settlement advice, waits for confirmation, and then opens the evidence for the reviewed deduction. Updated cases show which previously open questions were withdrawn and what to do next. Follow-up saves reuse the same request ID when a response is lost.

Verified in the installed Android app on the Samsung with the approved fictional case. The insurance goal opened the linked ₹1,200 deduction and resumed after a full app restart. The regression suite checked the evidence change when a second lab order is supplied. On the same Samsung, the isolated Chrome test verified typed-code portal access, consented guest transfer and retry, private follow-up outcome tracking, account isolation, and downloading and revoking a revision-bound PDF. The expiry and RLS checks ran in the isolated test suite. The hosted portal, hosted report links and the native follow-up and guest transfer endpoints have separate staging gates.

| Checkpoint | Status | Dependency or safety gate |
| --- | --- | --- |
| India assistance policy lookup | Live on Render, verified on Samsung | Expand the catalog by campus and source after review. |
| Revocable report links | Implemented on the feature branch | Local API, PostgreSQL grants and deletion, and Chromium download/revocation passed. Apply the migration on isolated staging and verify the existing Android app before enabling the server flag. |
| Approved follow-ups and outcomes | Implemented on the feature branch | Patient-owned due dates, status changes, reference numbers and confirmed outcomes. Stage and test in the Android app. Live delivery remains gated separately. |
| Guest and device-only review | Implemented on the feature branch | Manual on-device ledger and total comparison. Account transfer needs explicit consent and binds retries to the selected account. Local storage and reopening passed on the Samsung. Verify explicit transfer with an isolated staging account. |
| Web patient experience | Implemented on the feature branch | Chromium passed an isolated typed-code session, small viewport, PDF upload, editing and confirmation, evidence, export, expiry and account separation. Verify with staged auth before enabling the portal. |
| Live advocate | Partial | Device handoff checks the exact approved wording and evidence revision. Patients can withdraw approval. Provider delivery awaits a provider, sender and caller identities, a consent process, and controlled test destinations. |
| Employer programme | Not shipped | Decide whether an employer receives aggregate reporting only. Explicitly define participant consent and access boundaries before a pilot. |
| Payments or success fees | Not shipped | Define what counts as verified savings, how consent and disputes work, and the financial obligations before choosing a payment provider. |


## BetterBill feature comparison

The comparison follows the [BetterBill feature map](https://github.com/matmanna/betterbill#feature-map). FairBill uses Indian hospital tariffs, medicine references, insurer documents and scheme guidance.

| Workflow | FairBill status |
| --- | --- |
| Bill intake, line confirmation and evidence | Android supports photo, PDF and text intake with editable lines and a care-not-received flag. Deterministic checks cover duplicate orders, quantity evidence, missing itemisation, bill arithmetic and insurer balance. |
| Published prices and help paying | Published rate and medicine comparisons use supported Indian sources. The policy lookup shows a verified source for a registered campus. Reopening shows the result first and can start a dated follow-up on the case. Verified lookups can show an in-app completion popup. The check and popup use the active app session. |
| Action, timeline and PDF | FairBill drafts billing questions, gates the device handoff on exact approval and tracks patient-confirmed follow-up outcomes. Patients can export a redacted PDF. Automated email has a controlled, disabled-by-default Resend pilot. Live voice and transcripts await a team telephony account, consent flow and test destinations. |
| Private report links, guest review and web | FairBill has revocable report links, device-only manual review with an explicit account transfer, and a web patient portal. Guest photo review reads supported tables locally and keeps the original visible for corrections. Public report links and the web portal still have separate staging and release checks. |
| Employer and payment workflows | Group review, bulk checkout and verified-savings fees require product and consent decisions before implementation. |

## Report sharing release gate

Sharing is disabled unless the API is explicitly started with `FAIRBILL_REPORT_SHARING=1`. The Android screen appears only when the hosted API advertises `report-links`. The existing local PDF export is available independently.

From a reviewed case, preview the redacted packet, choose an expiry, and agree to share that revision. Creating a link and opening the system share menu are separate actions. The owner can revoke access from the packet screen. An evidence revision change, case deletion, account deletion, expiry, or revocation ends new downloads. Recipients can retain any already-downloaded copy.

The server stores a SHA-256 hash of a random 256-bit token and pins a private case snapshot. The link fragment stays out of HTTP URLs. The landing page reveals no report data and only requests a download after the recipient presses its button. Both the landing and download use no-store and noindex headers. The API checks availability again after PDF rendering.

Reproduce the local verification with the backend test suite and the following isolated PostgreSQL test. The PostgreSQL harness uses temporary tools and synthetic account records.

```sh
npm install --prefix /tmp/fairbill-sql-test --no-audit --no-fund @electric-sql/pglite@0.6.0
FAIRBILL_SQL_TEST_TOOLS=/tmp/fairbill-sql-test node supabase/tests/report_links.mjs
```

Before enabling sharing, verify the migration and end-to-end flow on isolated Supabase staging. Verify the hosted feature flag and signing compatibility before updating the existing Android install.


## On-device ledger

The sign-in and Summary screens offer manual device-only review. Store up to 15 entered charges and an optional printed total in device secure storage. FairBill calculates totals in paise. On supported Android devices, the guest flow reads a local camera scan or a selected JPEG or PNG. The applicant confirms all visible charges in rupees and can edit rows beside the photo. When the table cannot be filled in safely, the photo stays visible for manual entry. Only confirmed charge values and the printed total enter the ledger. The guest flow does not call the assistance service. A signed-in patient can explicitly transfer those values when the API advertises `guest-adoption`.

A transfer is bound to its target account before upload. If the response is ambiguous, retry from the same account. The server returns the same private case for the same ledger. FairBill removes the local copy after receiving the saved case. The patient must review the imported lines against the original bill before confirming them.


## Web patient portal

The patient portal is disabled unless `FAIRBILL_WEB_PATIENT=1` is explicitly set on the hosted server. The portal uses the configured Supabase publishable credential to request typed email codes. Access tokens and case data stay in the browser page session, with no local or session storage writes. The portal clears the visible case and file selection when the service rejects an expired session.

Local Chromium verification used two fictional accounts behind an isolated auth fixture and generated itemised PDFs. The provider did not send any email. Verify code delivery and expiry in an authorized staging account before making the route available.


## Outreach approval and delivery

The hosted app validates the destination locally. On a backend that advertises `outreach-consent`, opening the device email app or dialer requires an explicit handoff tied to the current revision and approved draft hash. The patient can withdraw that approval before opening the external app. The case timeline records the patient's authorisation or withdrawal. The destination and delivery result stay out of that request, and the patient places the call or sends the letter from their own app.

Before connecting any delivery provider, approve sender and caller identities, test with controlled destinations, bind each approved action to the exact wording and verified recipient, and define cancellation, consent withdrawals, audit access and provider receipt handling. Obtain a separate decision on processing patient records with any external model or call provider.

### Controlled email pilot

The email control appears only for an explicitly enrolled case and uses the existing approval of the exact text. Selecting the email recipient and pressing Send approved email is a separate confirmation. FairBill records one attempt for the approved draft. An ambiguous provider response remains unknown and does not trigger a resend. Provider acceptance confirms submission to the provider.

To start a staging pilot, set `FAIRBILL_APPROVED_EMAIL=1`, `FAIRBILL_RESEND_API_KEY`, `FAIRBILL_EMAIL_FROM`, `FAIRBILL_EMAIL_CASE_ALLOWLIST`, and `FAIRBILL_EMAIL_RECIPIENT_ALLOWLIST` in the staging backend. The allowlists are comma separated. Use a verified sender domain, a fictional case and a team test inbox. Verify arrival in that inbox before enabling any broader rollout. Keep the key in server configuration. [Resend sender and domain setup](https://resend.com/docs/dashboard/domains/introduction)

## Pilot decisions

An employer pilot can start with a participation invitation and simulated aggregate reporting. Define opt-in consent, aggregation thresholds, suppression for small groups and retention before using real participation data. Keep cases, bills, contact details and individual outcomes private to patients.

A payment pilot requires a definition of verified savings and an independently checkable final bill or settlement, an explicit acceptance step, clear fees, and refund and dispute handling before any payment activation. Keep pricing and provider selection outside the patient flow until those decisions are made.


## What staging needs

Use a separate HTTPS API and Supabase project with private storage. Apply the migrations in `supabase/migrations` in order, including `20261126180000_fairbill_report_links.sql`. Verify the storage and database policies with two dedicated test accounts and fictional records. Configure the staging publishable key, a server-only service key, and typed-code auth for two approved test inboxes. Keep the Samsung’s existing install on production. Use the staging portal in a private browser session and an approved separate Android test target for staging mobile checks.

| Feature | Required staging setup | Acceptance check |
| --- | --- | --- |
| Policy lookup | Staging API advertises `policy-lookup` and can reach the registered official hospital pages. | From a fictional case, select a registered hospital and verify the excerpt against the original URL. Exercise an unavailable source and an unsupported hospital. |
| Revocable links | Apply the report-link migration and enable `FAIRBILL_REPORT_SHARING=1` on staging. | Create a link with consent for the current revision. Open the redacted PDF as the recipient, revoke the link, then separately verify expiry. The second account cannot manage the owner's links. |
| Follow-ups | Staging API advertises `follow-ups` and has a fictional reviewed case. | Save and reopen a due date, status, reference and patient-confirmed outcome. Retry without creating a duplicate. |
| Guest transfer | Staging API advertises `guest-adoption`. Use a fictional ledger and both test accounts. | Enter a charge locally, sign in and explicitly transfer. Verify the saved case, safe retry, removal of the local copy after success and account separation. |
| Web portal | Enable `FAIRBILL_WEB_PATIENT=1` on the staging API and configure typed-code auth. | Verify staged code delivery and expiry, PDF intake through confirmation, redacted export, returning to sign-in after expiry and separation between the accounts. |


### Local verification

With the server dependencies installed and `npm ci` run in `mobile`, run:

```sh
FAIRBILL_TEST_PYTHON=/path/to/venv/bin/python scripts/verify-fairbill-parity.sh
```

Set `FAIRBILL_SQL_TEST_TOOLS` to the temporary PGlite tools directory described above to include the migration, RLS, expiry and revocation checks. The command uses fictional inputs, local auth fixtures and temporary databases. The patient PDF test imports a fresh invoice, confirms it, adds a second service order, verifies that the duplicate question is withdrawn and the separate quantity question persists, then checks the exact draft approval and the redacted PDF.

## On-device case suggestions

The case Review tab can surface one next action from confirmed evidence. A local pass checks explicit quantity × unit price and exact dated repeated order references. On a completed review, it uses only active findings with source rows that still match the current document hash. An unconfirmed document or a review awaiting new evidence suppresses the previous suggestion.

Two bundled four-feature rankers choose the most relevant grounded question and, where supported, a missing document to add. Both operate on candidates emitted by deterministic rules. An active question needs all of its document sources to match the current revision. A document recommendation adds the selected preference only as a ranking feature and links to the actual question. Run `python3 scripts/train-bill-check-model.py` to regenerate the weights or add `--evaluate` for the separate fictional ranking suite. The evaluation measures prioritisation on fictional cases. Billing accuracy and real-patient performance require separate validation.

Android users can enable Bill review alerts in Profile. On successful invoice confirmation, FairBill runs the same local evidence check and posts one generic, revision-deduplicated notification if it has a grounded candidate. Opening the alert goes to that case. New evidence, deletion, disabling alerts and account changes remove the applicable alert. Android notification permission is required for delivery.

The Android photo reader corrects row alignment for measured tilt and prepares an upright, full-frame JPEG for oversized inputs. OCR and upload use that same bounded copy. A normal-sized image or PDF keeps its existing upload path. FairBill removes the temporary copy when the request finishes, fails or is cancelled. The scan UI shows the current phase, a document preview and recovery actions.

Android invoice photos use the bundled ML Kit Latin reader first. If the recognised charge table does not add up to one printed total, the reader can make another pass on a locally straightened copy when it measured a page tilt. If the result still does not reconcile, Android 8 and later can run [PaddleOCR PP-OCRv6 Small](https://www.paddleocr.ai/latest/en/version3.x/inference_deployment/cross_platform/android_deployment.html) with ONNX Runtime for a separate local read. The corrected image is used only for OCR. The app adopts a subsequent transcription only when it shows rupee currency, adds a charge, preserves the lines already read in their original order and reconciles to the printed total. OCR remains provisional until confirmed. Both readers run on the phone. FairBill still uploads the selected photo and provisional text to the existing case API to save the document.

The Android build fetches and verifies 31.2 MB of Apache-licensed Paddle model files using fixed revisions and SHA-256 checksums. The build bundles the verified weights so patients do not need a model download or a provider key. The Android SDK source and license come from [PaddleOCR commit dab3fe3](https://github.com/PaddlePaddle/PaddleOCR/tree/dab3fe35379033fdcb2d0e9572fac0b36c9a9ebf/deploy/ppocr-android/ppocr-sdk). PP-OCRv6 Small supports Latin-script text. Hospital invoices primarily printed in Indian scripts require separate OCR and parser evaluation.

On the Samsung SM-S942B, FairBill 2.5.0 produced no structured charges from a fictional bill photo angled at 18°. The 2.5.1 candidate opened the same photo in the normal patient app and showed all three printed charge amounts (₹161, ₹240.75 and ₹37.50) and the printed ₹439.25 total. One item still needed its unit rate checked. This test used a photo from the Android picker. It did not cover physical camera capture or real bills.

Android schedules the ranker through JobScheduler and can finish while the app is in the background, subject to system scheduling. The queue and scores are memory-only. A process restart discards pending work and a reopened case can create a fresh suggestion. Other platforms rank in the app. Jobs receive an opaque token. The native bridge receives only bounded numeric features and no records, OCR text, source locations, or credentials. The suggestion does not require additional network access once the case is loaded. Opening its source or running the full review uses the existing patient workflow.
