# FairBill patient-flow verification

## Builds and targets

- Feature source `013cba3b21612fbdd487989a8bb57109fc403f7f` on `fairbill/parity`, followed by rupee label fix `9aebbd0c87d7d3330384aedbdeeb01c2c5876b44`.
- Android 37 isolated emulator, `dev.honeypotato.fairbill`. The test APK uses the feature bundle and a loopback service with fictional accounts. APK SHA-256 `711b7bd31533533b68e67430340209497af2c5125c24c7a1d5d2ce056d61406d`. This APK is for the emulator.
- Samsung SM-S942B. Gradle assembled a native hosted release at `013cba3`. The APK uses `dev.honeypotato.fairbill`, the same signing certificate and hosted HTTPS API, no cleartext support and no added permissions. SHA-256 `70d8a54c7837e1254224fe8a965d8f05e6d03d11d41ca5ab9c4cf445e9906b32` was verified after an in-place install. FairBill opened to the signed-in interface. The rupee fix was rebuilt and also installed in place. Its APK SHA-256 `0b5c868eaf4bd47f26decbf037cf441441f4f8622267e219989577f0836fcf7d` and returning session were verified after install. The emulator and local test services were closed. No patient case was opened.
- iOS. CoreSimulatorService disconnected during runtime discovery. No simulator or iPhone build was exercised.
- Live API. A read-only /v1/health request returned hosted, healthy, no demo and advertised `india-review` only.

## Mobile matrix

| Workflow | Isolated Android | Samsung | Evidence or remaining check |
| --- | --- | --- | --- |
| Cold launch and returning user | PASS, cold launch | PASS, launch after in-place update | The latest emulator test APK launched the sign-in screen. The verified native Samsung APK opened into the existing signed-in session. |
| OTP, expiry and account separation | BLOCKED | NOT RUN | The app accepted the fictional email and rejected an invalid code. Android Back and intermittent UiAutomation failures interrupted the remaining run. Verify a successful code, signed-in restart, expiry and a second account. |
| Camera permissions, scanner and document intake | NOT RUN | PASS, upload and paste navigation | The Samsung opened both sheets and cancelled each with Android Back on both hosted APKs. No file picker or submission. Permission denial, photo/PDF upload, extraction, discard, retry and confirmation still require a test account and fictional bill. A physical paper scan remains separate. |
| Cases reopen, filters and pagination | NOT RUN | NOT RUN | Logic regressions passed for refresh retry, next page retry and stale response suppression. Run the UI with 21+ fictional cases. |
| Archive, restore, delete and cancel | NOT RUN | NOT RUN | Check the exact case in the dialog and keep/cancel paths using fictional cases. |
| Assistant, evidence, policy and revision | NOT RUN | NOT RUN | Backend tests cover official policy success, unavailable, stale and unsupported, evidence revisions and consent. Check the patient UI through a supporting document and review refresh. |
| Redacted packet, PDF viewer, save, share and report link | NOT RUN | NOT RUN | Browser proved redacted PDF download and revocation from a fictional case. Verify local open/save, share cancellation and link lifetime on mobile. |
| Follow-ups, approval and guest transfer | NOT RUN | PASS, on-device ledger only | The Samsung saved and reopened a fictional ₹450.20 charge and cleared the local ledger. The visual check found an incorrect glyph in the two amount labels. The rebuilt APK displayed ₹ in both labels and the empty total. Backend tests cover ownership, idempotency and stale/revoked consent. Transfer, follow-ups and outreach authorisation still require hosted staging. |
| Appearance and interaction | PASS, dark sign-in only | PASS, appearance switching and Back | On the new APK, switched through Dark, Light and System, checked a black background pixel in Dark, restored the original preference, and returned to Settings with Android Back. Verify large fonts, reduced motion, TalkBack and poor-connection recovery separately. |

## Independent verification

- 128 backend tests, eight mobile logic/config tests and TypeScript passed. The hosted Android bundle exported with production configuration guards. Report-link grants, private storage and deletion cascades were tested in an isolated PostgreSQL runtime.
- Chromium at a 390 px viewport exercised fictional typed-code rejection/acceptance, itemised PDF intake, row edits, confirmation, evidence with ₹, redacted PDF download, session expiry and account separation through the web patient entry. A separate Chromium recipient test verified explicit PDF download and loss of access after revocation.
- The policy test found official excerpts for the two registered hospitals. Report links and the web portal remain disabled by default. Stage the migration and verify approved test-account auth and policy reachability before enabling hosted gates. Provider delivery and payments require separate approval and configuration.

## Dock and patient journey

- `5326788812654c3656180dc8d4b2a542b6d50d1e` passed on the Samsung at 100% and 125% text size. The Paste row opened from its center after scrolling it into view. Its visible bounds and the last intake action stayed above the dock. The dock’s tab area shrank from 963 px to 612 px on scroll and expanded to 963 px at the top. The paste keyboard opened, Android Back dismissed it, and a second Back returned to Summary. The original system text size was restored.
- `7e8109590c6d4a10b378baca0f3cfef5eefaa0b2` removes the two automatic tours. On the existing signed-in Samsung, the returning Summary had no guide. Help showed all three review steps in Light at 100% and Dark at 125%. Android Back returned to Settings and the original preferences were restored. The empty Summary checks for an existing case before showing the optional guide. Three local state tests cover a fresh empty account, persistence after dismissal, a returning account and an unavailable case list. Fresh signed-in Android UI remains unverified without an approved isolated account and staging.
- The new real-case API regression uploaded a fictional PDF, confirmed its lines, and attached two service orders across checks. The duplicate question was withdrawn after the second order. The ₹100.00 quantity question stayed open, the ₹1,200.00 invoice total remained stable and the conditional total moved from ₹600.00 to ₹1,100.00. Both revisions and sources remained available. A stale draft approval was rejected, and the current draft was approved without a delivery receipt. The redacted PDF contained the current quantity question and conditional total.
- Local verification ran 129 backend tests, 11 mobile tests, TypeScript and the PostgreSQL migration and access checks. A fresh read-only lookup verified the excerpts on both [AIIMS R.P. Centre](https://aiims.edu/index.php/en/2023-07-19-08-55-03) and [MPMMCC Varanasi](https://mpmmcc.tmc.gov.in/departments/medical-social-works). The connected FairBill hosting resources show the existing API and database, with no dedicated FairBill staging environment visible.
- The changed confirmation photo preview uses the currently captured image when it remains available in the session. The PDF path identifies the document and opens the extracted source text. Reopening an original PDF and retrieving older originals from cloud storage remain separate work. Native capture, retry, row correction, new-evidence refresh and opening or saving the redacted PDF were not rerun against a staging case. Physical paper capture, fresh code sign-in, TalkBack, Reduce Motion and iOS/VoiceOver remain unverified.

### Design and accessibility references

- **PASS, palette check.** Nine text and background role pairs per theme exceeded 4.5:1. The minimum was 5.18:1 in Light and 7.98:1 in Dark. This checks the theme values for text, hints, errors and controls. [WCAG contrast minimum](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)
- **PASS, dock and system Back on the Samsung.** Visible actions cleared the dock at both tested sizes. The shared icon button and the source disclosure use 48 dp targets. Native assistive-technology review remains untested. [Android accessibility](https://developer.android.com/design/ui/mobile/guides/foundations/accessibility) · [Android edge-to-edge](https://developer.android.com/develop/ui/views/layout/edge-to-edge) · [Apple accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility)
- **Implemented, native scan-path test pending.** Keep the selected photo visible during reading, use indeterminate progress while time is unknown, and offer file retry or replacement. Motion follows the existing system preference handling. [Apple Notes scanning](https://support.apple.com/en-us/108963) · [Adobe Scan for Android](https://www.adobe.com/devnet-docs/adobescan/android/en/scan.html) · [Apple progress](https://developer.apple.com/design/human-interface-guidelines/progress-indicators) · [Apple motion](https://developer.apple.com/design/human-interface-guidelines/motion) · [Material progress](https://m3.material.io/components/progress-indicators/guidelines)
- **Implemented, native correction-path test pending.** Put edit actions next to each charge, keep values through validation and show the error beside the affected field. [GOV.UK Check answers](https://design-system.service.gov.uk/patterns/check-answers/) · [NHS error messages](https://service-manual.nhs.uk/design-system/components/error-message) · [Material text fields](https://m3.material.io/components/text-fields/guidelines)

## Profile, case library and dock appearance

- `8f16f89e79f08314b95a20e7e2bdc3e4c6f962c7` built a native hosted APK, SHA-256 `5cffe929d300239f862cabc3655702c17bd8ecc1ebf1a027cd6bed71dfbbb4f4`. It retains the existing package, certificate, HTTPS API and permissions. The Samsung APK hash matched after the in-place update.
- The first dock treatment showed a hard edge on the Samsung in Light. The replacement feathers the backdrop in both themes and keeps the ordinary black surface outside the dock in Dark. It uses a decorative fade since the clearance keeps scroll content above the dock; a blur under the dock would sample the flat background.
- Local case-library checks exercised zero, one, mixed and 22 fictional cases, preview and full lists, filters, and hiding counts while a cursor remains. A local API test fetched a real first and second page, with 22 unique cases and no cursor on the last page. Server fixtures did not modify hosted cases.
- On the Samsung, the top avatar opened the dedicated Profile from Summary and Cases. Visible Back returned to Summary. Android Back from a temporary changed name opened the discard warning. Keep editing retained the local draft and Discard returned to Cases. The Settings shortcut opened the same Profile and Back returned to Settings. Sign out and Delete account appeared under Account management. No action there was invoked.
- Local profile auth testing used a fictional account and intercepted requests. A failed save kept the existing session and metadata. Retrying the same edit published the fields returned by the auth service. No profile save was sent on the Samsung.
- The complete local run passed 130 backend tests, 16 mobile tests, TypeScript and the isolated PostgreSQL access and expiry checks.

The Samsung was used for navigation only in the case library. The preview expansion and cursor checks used fictional fixtures and the local API. No hosted case was opened or changed.

## LifeAnchor visual refresh

- The signed hosted Android APK, SHA-256 `3e38e82849a683001f337a12c177db811b16c69e6b7ef36510f098fe0a4ad07a`, matched the installed copy on the Samsung SM-S942B after an in-place update. APK verification checked package and signing identity, the hosted API and auth configuration, and unchanged Android permissions.
- Actual Samsung screenshots measured `#000000` on the dark canvas and `#151515` in the intake cards. The dark upload sheet also had a black canvas and neutral controls. Light keeps the dotted paper and the same intake actions. The 13 checked foreground/background pairs per theme had minimum ratios of 6.64:1 in Light and 8.17:1 in Dark.
- Local verification passed 130 backend tests, 16 mobile tests, TypeScript and the isolated PostgreSQL migration and access checks.
- On the signed-in Samsung in both themes, Summary, Upload, Paste with the keyboard and Android Back, the dedicated Profile, and the Cases filters worked. At 125% system text, the intake actions cleared the dock and the on-device amount field was accessible. Appearance and text size were restored. This visual pass did not create, upload or open any hosted case.

## Profile icons and illustrations

- The signed Android APK, SHA-256 `6b2a391cb832b66262ef05231c7a58578e8b86e4692fecc0364a56e08b31f95a`, matched the in-place Samsung SM-S942B install. Package, signing certificate, hosted settings and requested permissions matched the preceding build.
- Original artwork for all 14 small illustrations and the empty Cases state was reviewed in both palettes at 36–46 dp for small artwork and 150 dp for the empty state. The large case illustration was rendered in isolation because the phone check used the existing account without changing its cases.
- The full local run passed 130 backend tests, 17 mobile tests, TypeScript and the isolated PostgreSQL access checks. Mocked authenticated profile tests exercised saving the icon, a failed save and retry, reopening or switching accounts, rejecting a stale-account write and restoring the default.
- In Light and Dark on the Samsung, Profile showed six options. Selecting Moon updated the checked tile. Android Back offered Keep editing and Discard changes. Keeping edits retained the preview, and discarding restored the existing selection on reopening. The new scan motif rendered on Summary, and the sampled dark canvas and cards remained neutral. The handset test did not save to the user's profile.

## Import retry hardening

- Summary retries reuse the original upload key for the same selected file or unchanged pasted text. A versioned result only opens the unconfirmed document with that exact key. Supporting-document retries read the current case snapshot, instead of reopening an older replay snapshot. The visible warning for an unavailable original names extracted text accurately.
- A local API test submitted a fictional PDF, added another document, and repeated the first upload key. The replay retained the original document ID; the live case retained both documents and only one stored copy of the invoice. Mobile regressions cover matching a document by ID, rejecting an unrelated or confirmed document, and the fallback for a legacy response.
- 131 backend tests, 19 mobile logic tests, TypeScript and the isolated PostgreSQL migration and access checks passed. The new retry code was not installed on the Samsung. An isolated Android run against a staging account is still needed to confirm a connection-loss retry through the screen, and a scan of a physical bill remains unverified. No production case or configuration was changed.

## Android 0.2.1 layout verification

- The Samsung SM-S942B received an in-place hosted APK update. Summary, Upload, Paste, Cases and Android Back passed in Light and Dark. At 125% system text, all intake actions were reachable above the dock. The check did not submit a bill or change saved cases.
- The public ARM64 APK matches the handset build except for signing metadata. It uses the same release certificate as 0.2.0. APK SHA-256 `1557d151706fc160e3a7f23a5adc7f6ca50f6603934f3358813bcdc94273c62d`.
- Local checks passed 131 backend and 21 mobile tests, TypeScript and the isolated PostgreSQL verification. Browser checks covered the final Samsung captures in both themes, viewport widths of 320–1440 px, 200% text, keyboard navigation and the evidence walkthrough.
- The final standalone APK rendered the casebook, calendar and evidence artwork via the Kotlin view in Settings → What’s new in both themes on the Samsung. This check covered the shared renderer without opening a patient case. The SVG fallback remains available on iOS and in Expo Go.

## Android 0.2.2 review UI

- Kotlin renders the shared Android icon set and the panels used for import status, charge review and What’s New. Expo Router still handles navigation and TypeScript still manages review edits, consent, and requests. The fallback uses the same copy and icon paths.
- In-place checks on the Samsung covered the native What’s New panel, Upload and Paste entry, Cases, and Android Back in Light and Dark. No hospital bill was submitted to the hosted API in this run. The extraction and confirmation API regression suite used fictional data locally.
- The website What’s New link and release notes passed keyboard, 200% text and responsive checks from 320 to 1440 pixels. The interactive evidence example still works. The signed ARM64 APK SHA-256 is `059da590f5ab3f995353b846610cf11d99b8fb72da98a29f20883bf738d37243`.

## Android 0.2.3 artwork and cases

- The installed Samsung build matched APK SHA-256 `e6cd658dc3d099efae6150a9a7fffd644f625a51b246a9a3237832506105bb2f`. In Light and Dark, the redesigned Summary and scan control rendered, populated case rows were present, and the Cases filters responded. The test did not open, edit or submit a bill.
- The signed ARM64 release matched the handset build outside signing metadata. The hosted release APK SHA-256 is `2887509d50811b91f5ac502e4c77a4a04b50452a32e19ad1466fe9c58fcd330a`. Kotlin compilation, 131 backend tests, 21 mobile tests, TypeScript and the isolated database checks passed.
- Desktop and mobile browser checks covered the new case and scan copy, What’s New, handset screenshots in both themes, keyboard navigation and the evidence walkthrough.

## Android 0.2.4 scan icon and case filters

- Light and Dark on the Samsung rendered the larger scan icon. Its visible ink bounds grew from 18 × 17 pixels to 37 × 33 pixels in the matching Light screenshot crops.
- The swipe underlay starts hidden and becomes visible only while the row has a horizontal offset. Nine rapid filter switches on the updated Samsung build showed zero full-width action flashes in 94 captured frames. The intermittent flash was not reproduced in the baseline recording.
- The installed development APK SHA-256 is `f7fec4d6d1fb38e9f28d36da947cfdec76cb5dcae20d74a571ab37d7e80ff887`. The matching release-signed ARM64 build SHA-256 is `37c7847cf8c30ae0f422fc5846683f39aad81a982e26deb1866a62a6449b0509`. The release build, TypeScript, 131 backend tests, 21 mobile tests, and isolated database checks passed.

## Android 0.2.5 appearance and header

- Samsung checks in both themes confirmed shared left gutters and vertically aligned scanner, wordmark and profile control. The three illustrated appearance choices fit at 125% text, Dark persisted across a relaunch, and System could be selected again.
- The guarded case swipe from 0.2.4 still revealed Delete during an intentional drag. Android Back cancelled the confirmation. No bills were opened, saved or modified in these checks.
- The APK built with Kotlin and passed TypeScript, 131 backend and 21 mobile tests, and isolated database checks. The signed ARM64 APK SHA-256 is `1176efa85f0e5e198ce4ba2e7cf33ec54f5038256db9669fd43bc1d37e8adfac`.
- The website’s What’s New section used matching appearance screenshots in both themes. Browser checks passed at widths from 320 to 1440 pixels and at 200% text, including keyboard navigation and the evidence walkthrough.

## Android 1.0 review flow checkpoint

- The same-signer hosted APK was installed in place on the Samsung SM-S942B and the handset checksum matched `3bebc9430a6f7d2e1e06078fed0b3d24c4d4a68f30c83af4d581185097299c27`. The backend, app permissions and existing sign-in were preserved.
- Verified upload and paste entry, Android picker cancellation, invoice and settlement source lines, Back from linked evidence, and the ₹1,200 deduction displayed separately from the ₹1,23,830 invoice total. Evidence links land on the cited row in read-only mode, and full documents still provide editing.
- The loading screenshot was captured during a real PDF request. The screen kept the selected file and discard action visible. The duplicate fixture was rejected, the recovery action appeared, and the fictional case kept its two confirmed documents.
- Next steps opened the saved unsent letter, prepared an unapproved billing call script, and opened the redacted PDF preview. Open, Save and Share actions were present. This pass stopped at preview with no contact or sharing.
- The release build, TypeScript, 141 backend tests, 21 mobile tests and isolated PostgreSQL checks passed. Physical paper capture, iOS and the new loading screen with Android Reduce Motion were outside this pass.

## Hospital policy and model ranking on Samsung

Samsung SM-S942B ran in-place QA updates with the existing FairBill 3.1.9 package, matching signer, native resources and hosted configuration. The Gradle cache could not resolve the native build. The test APKs embedded the verified current JavaScript bundles into the existing native package. These APKs are for device checks.

- Started a fictional bill through Paste text, confirmed the extracted charge and ran the bill review. Opened ACTREC assistance through More review tools, started the live lookup and left the sheet. Review showed the running check and then the verified result for the same case.
- Simple showed the next step and hospital source. Advanced also showed the official excerpt and section. The result survived navigating to Settings and reopening the case. Next steps showed the on-device model selecting the ACTREC policy action in both views.
- The follow-up build showed a completion popup after the verified answer, reopened the result above the hospital picker and saved a dated assistance follow-up on the fictional case. Back returned to the policy result. Restored the original Simple preference.
- TypeScript, 72 mobile tests and 204 backend tests passed. The backend suite skipped 15 tests. Device checks used the existing hosted service with a fictional document and kept the installed sign-in. OS notification delivery and task recovery after a full process restart are outside this app-session workflow.

## Guest photo and expanded assistance sources

The Samsung SM-S942B used a same-signer in-place FairBill 3.1.9 QA update with the existing Android resources and hosted configuration.

- Selected a fictional JPEG from Downloads and confirmed three OCR lines against the source preview. The ledger showed ₹400 in charges, ₹450 printed and a ₹50 difference. Gemma chose the printed-total check given the total and matching-line options. The fictional charges transferred only after the account consent checkbox and action.
- The revised charge rows kept the amount and edit controls beside the charge. Changed the fictional consultation from ₹100 to ₹110 in the inline editor before confirming any change. A cover-sheet image with no charges still displayed the original with manual entry. These checks used the signed-in entry to the same device-only review component. Signed-out launch and a physical camera scan through the guest entry still need their own run.
- NIMHANS and Rajiv Gandhi Government General Hospital appeared in the installed app. The live service returned its unavailable state for the new entries and the app offered the correct official link. In Chrome on the same Samsung, an isolated local candidate API fetched and verified the real wording from both public sites. No backend deployment was needed for the isolated test.
- The controlled email adapter passed tests for exact text and recipient, duplicate requests, ownership, withdrawn approval and an uncertain provider response using a fake transport. The pilot remains disabled. Live email delivery and voice or transcript capture were not part of the device check.
