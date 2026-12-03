#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
test_python="${FAIRBILL_TEST_PYTHON:-python3}"
compiled="$(mktemp -d)"
trap 'rm -rf "$compiled"' EXIT

(
  cd "$root/server"
  env -u GEMINI_API_KEY "$test_python" -m pytest -q
)
(
  cd "$root/mobile"
  npm run typecheck
  ./node_modules/.bin/tsc --target ES2022 --module commonjs --esModuleInterop \
    --resolveJsonModule --skipLibCheck --outDir "$compiled" src/case-intent.ts src/bill-checks.ts src/india-coverage.ts src/source-suggestions.ts src/price-review-status.ts \
    src/published-prices.ts src/policy-lookup-tasks.ts src/guest-photo.ts
  FAIRBILL_COMPILED_INTENT="$compiled/case-intent.js" \
    FAIRBILL_COMPILED_BILL_CHECKS="$compiled/bill-checks.js" \
    FAIRBILL_COMPILED_CITIES="$compiled/india-cities.js" \
    FAIRBILL_COMPILED_COVERAGE="$compiled/india-coverage.js" \
    FAIRBILL_COMPILED_PUBLISHED_PRICES="$compiled/published-prices.js" \
    FAIRBILL_COMPILED_PRICE_REVIEW_STATUS="$compiled/price-review-status.js" \
    FAIRBILL_COMPILED_POLICY_TASKS="$compiled/policy-lookup-tasks.js" \
    FAIRBILL_COMPILED_GUEST_PHOTO="$compiled/guest-photo.js" \
    FAIRBILL_COMPILED_SOURCE_SUGGESTIONS="$compiled/source-suggestions.js" node --test tests/*.test.cjs
)
if [[ -n "${FAIRBILL_SQL_TEST_TOOLS:-}" ]]; then
  node "$root/supabase/tests/report_links.mjs"
  node "$root/supabase/tests/retention_transport.mjs"
fi
