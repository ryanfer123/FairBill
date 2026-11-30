#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root/mobile"
export NODE_ENV=production CI=1
export GRADLE_USER_HOME="${GRADLE_USER_HOME:-$root/mobile/.gradle-workspace}"
if [[ "${FAIRBILL_LOCAL_DEV:-0}" != 1 ]]; then
  export FAIRBILL_PLAY_BUILD=1
  : "${FAIRBILL_E2B_PACKS:?Stage the pinned E2B model with scripts/stage-fairbill-e2b.py first}"
fi
npm ci --include=dev --no-audit --no-fund
npx expo prebuild --platform android --no-install
cd android
if [[ "${FAIRBILL_LOCAL_DEV:-0}" == 1 ]]; then
  task=:app:assembleRelease
  artifact=app/build/outputs/apk/release/app-release.apk
  filename=FairBill-Android.apk
else
  task=:app:bundleRelease
  artifact=app/build/outputs/bundle/release/app-release.aab
  filename=FairBill-Android.aab
fi
./gradlew "$task" "-PreactNativeArchitectures=${FAIRBILL_ANDROID_ABIS:-arm64-v8a}" \
  --max-workers=2 -Dorg.gradle.jvmargs='-Xmx2500m -XX:MaxMetaspaceSize=700m' --console=plain
mkdir -p "$root/artifacts"
cp "$artifact" "$root/artifacts/$filename"
