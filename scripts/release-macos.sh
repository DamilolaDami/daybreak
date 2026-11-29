#!/usr/bin/env bash
# Developer ID + hardened runtime + Apple's notary service, like Mira.
# Supply non-secret APPLE_* metadata via DAYBREAK_SIGNING_CONFIG or the env.
# The notarization password stays in Keychain or the caller's environment.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
[[ "$(uname -s)" == Darwin ]] || { echo 'macOS is required.' >&2; exit 1; }
if [[ -z "${APPLE_SIGNING_IDENTITY:-}" || -z "${APPLE_ID:-}" || -z "${APPLE_TEAM_ID:-}" ]]; then
  config="${DAYBREAK_SIGNING_CONFIG:-$ROOT/apps/desktop/.signing.env}"
  [[ -f "$config" ]] || { echo 'Set DAYBREAK_SIGNING_CONFIG to your signing metadata file.' >&2; exit 1; }
  # The user-owned config contains certificate name, Apple ID and team ID only.
  source "$config"
fi
: "${APPLE_SIGNING_IDENTITY:?Missing signing identity}" "${APPLE_ID:?Missing Apple ID}" "${APPLE_TEAM_ID:?Missing team ID}"
export APPLE_ID APPLE_TEAM_ID
export CSC_NAME="${APPLE_SIGNING_IDENTITY#Developer ID Application: }"
if [[ -z "${APPLE_APP_SPECIFIC_PASSWORD:-}" ]]; then
  APPLE_APP_SPECIFIC_PASSWORD="$(security find-generic-password -s "${DAYBREAK_NOTARIZATION_SERVICE:-dev.daybreak.notarize}" -a "$APPLE_ID" -w)"
fi
export APPLE_APP_SPECIFIC_PASSWORD
export CSC_IDENTITY_AUTO_DISCOVERY=true
pnpm --filter @daybreak/desktop build
pnpm --filter @daybreak/desktop exec electron-builder --config electron-builder.json --mac dmg zip --arm64 --publish never
APP="$ROOT/apps/desktop/dist/mac-arm64/Daybreak.app"
codesign --verify --deep --strict "$APP"
xcrun stapler validate "$APP"
spctl --assess --type execute --verbose "$APP"
# The app is already notarized by electron-builder. Notarize its signed DMG
# separately so the outer downloadable container also has an offline ticket.
version="$(node -p "require('./apps/desktop/package.json').version")"
dmg="$ROOT/apps/desktop/dist/Daybreak-$version-arm64.dmg"
result="$(mktemp)"
trap 'rm -f "$result"' EXIT
xcrun notarytool submit "$dmg" --apple-id "$APPLE_ID" --team-id "$APPLE_TEAM_ID" --password "$APPLE_APP_SPECIFIC_PASSWORD" --wait --output-format json > "$result"
node -e 'const fs=require("node:fs");const {z}=require("./apps/desktop/node_modules/zod");const r=z.object({status:z.string(),id:z.string()}).parse(JSON.parse(fs.readFileSync(process.argv[1],"utf8")));if(r.status!=="Accepted"){console.error("DMG notarization:",r.status,"submission:",r.id);process.exit(1)}console.log("DMG notarization accepted:",r.id)' "$result"
xcrun stapler staple "$dmg"
xcrun stapler validate "$dmg"
echo "Signed and notarized: $APP"
echo "Installer: $dmg"
