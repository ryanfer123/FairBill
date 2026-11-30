# FairBill

FairBill helps patients in India understand an itemised hospital bill and prepare questions for the billing team. It links each finding to evidence instead of guessing what the patient owes.

**[Download the Android APK](https://github.com/ryanfer123/FairBill/releases/latest)** · [Product site](https://fairbill-product.onrender.com/) · [Privacy](https://fairbill-api.onrender.com/privacy)

The signed ARM64 APK and its SHA-256 checksum are on the release page. Open **Try a bill review** to see how FairBill reads an itemised bill, checks charges and updates a question when new evidence arrives. The practice uses fictional charges on your device.

Built by Team Honey Potato for AgenticX.

## Government health cover

In **Government health cover**, choose the treatment city to see official scheme routes. The guide lists at least five hospitals each in Hyderabad, Bengaluru, Mumbai, Chennai and New Delhi. In **Profile**, you can save optional coverage details on this phone and reuse them for your own bills. [Official references and scope](docs/india-coverage.md)

## Patient workflow

1. **Add the bill.** Scan a photo, upload a PDF or image, or paste itemised text. Add supporting documents such as a lab order or insurer settlement.
2. **Confirm what was read.** Check charges against the source lines. Correct extraction errors and mark services you did not receive before running the review.
3. **Review billing questions.** FairBill checks for repeated charges, quantity and arithmetic issues, and differences against an insurer's settlement. The case assistant suggests the next step based on the confirmed records. When new evidence explains a charge, rerunning the review can withdraw that question while preserving prior revisions in the timeline.
4. **Decide what to share.** Approve the exact letter or call script before opening your email app or dialer. Preview, open, save, or share the redacted evidence PDF. FairBill does not send email or call a provider on its own.

On Android, enable **Profile → Bill review alerts** if you want a private notification when the local check finds something after you confirm a bill.

FairBill calculates amounts in integer paise. The conditional total shows what could change if billing accepts the questions. It keeps insurer deductions separate. See the supported campuses, tariff dates and policy wording in [India pilot sources](docs/india-pilot-sources.md).

**Appearance:** Open **Settings → Appearance** for System, Light, or true-black Dark. The choice is saved on the device.

## Build Android

Prerequisites: Node.js 22.13+, Java 17, the Android SDK with NDK `27.2.12479018`, and `adb` if installing over USB. Set `ANDROID_HOME` to the SDK path.

```sh
git clone https://github.com/ryanfer123/FairBill.git
cd FairBill
export FAIRBILL_SUPABASE_PUBLISHABLE_KEY='your-project-publishable-key'
python3 scripts/stage-fairbill-e2b.py /path/to/gemma-4-E2B-it-UD-IQ2_M.gguf /tmp/fairbill-e2b-packs
FAIRBILL_E2B_PACKS=/tmp/fairbill-e2b-packs ./scripts/build-android.sh
```

The Android release bundle targets ARM64, uses the hosted HTTPS backend and includes two install-time E2B asset packs. The bundled model runs locally. For USB testing use the complete signed split APK set from [bundletool](https://developer.android.com/tools/bundletool) and the signing key of the existing installation. The regular app opens and uses deterministic checks if the device is short of memory or storage. See [model packaging and verification](docs/local-investigation-policy.md#android-coordinator). Use only the Supabase **publishable** key in the client; the service key belongs on the server. See [hosted app setup](docs/hosted-app.md) for environment overrides and release requirements.

## Run locally

Install Python 3.13, [uv](https://docs.astral.sh/uv/), and Tesseract with English language data. In one terminal:

```sh
./scripts/run-demo.sh
```

In another terminal:

```sh
FAIRBILL_LOCAL_DEV=1 ./scripts/build-android.sh
adb install -r artifacts/FairBill-Android.apk
adb reverse tcp:8765 tcp:8765
```

The **local** build includes fictional documents and simulated outreach. Use it to try the evidence-revision workflow: a second lab order can resolve a duplicate-charge question while a separate quantity question remains open. The hosted patient build does not include the sample case or simulate communications. Don’t put real patient records into the local demo.

## Tests

From the repository root:

```sh
(cd server && uv sync --locked --python 3.13 && uv run pytest -q)
(cd mobile && npm ci --include=dev && npm run typecheck)
make eval
```

The [evaluation report](docs/eval-report.md) records performance on fictional bills. It does not establish OCR accuracy, coverage, or savings on real patient records.

## Repository guide

| Path | Contents |
| --- | --- |
| [mobile/](mobile/) | Expo and React Native client |
| [marketing/](marketing/) | Product site, Android download and interactive example |
| [server/](server/) | FastAPI API, document extraction and billing checks, PDF export |
| [supabase/](supabase/) | Authentication, database migrations, and private storage |
| [demo/](demo/) | Fictional records for local use |
| [docs/](docs/) | [Architecture](docs/ARCHITECTURE.md), [API contract](docs/openapi.json), and setup |
| [scripts/](scripts/) | Build, local server, and API contract scripts |

[Hosted API health](https://fairbill-api.onrender.com/v1/health) · [Account deletion](https://fairbill-api.onrender.com/delete-account)


