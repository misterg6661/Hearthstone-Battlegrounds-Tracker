#!/bin/bash
# Lefordítja és aláírja a bgtribes helpert (macOS).
#
# Az aláírás KÖTELEZŐ: entitlementek nélkül a task_for_pid() elbukik, és a helper
# használhatatlan. Alapból az első elérhető "Apple Development" identitást használja;
# felülírható:  SIGN_IDENTITY="Apple Development: valaki (TEAMID)" ./build.sh
#
# Az eredmény: native/macos/bgtribes  (a .gitignore-ban, mert gépfüggő aláírás van rajta)

set -euo pipefail
cd "$(dirname "$0")"

OUT=bgtribes

# --- aláíró identitás kiválasztása ---
if [ -z "${SIGN_IDENTITY:-}" ]; then
    SIGN_IDENTITY=$(security find-identity -v -p codesigning \
        | grep "Apple Development" | head -1 | sed 's/.*"\(.*\)"/\1/')
fi
if [ -z "$SIGN_IDENTITY" ]; then
    echo "HIBA: nincs 'Apple Development' aláíró identitás." >&2
    echo "  Xcode > Settings > Accounts > Manage Certificates > + > Apple Development" >&2
    echo "  (ingyenes Apple ID is elég; Developer Program NEM kell)" >&2
    exit 1
fi

# a helper mellé csomagolt HearthMirror (GitHubról, ha van újabb)
./update-hearthmirror.sh

echo "fordítás..."
clang -fobjc-arc -O2 -framework Foundation -o "$OUT" bgtribes.m

echo "aláírás ezzel: $SIGN_IDENTITY"
codesign --force --options runtime \
    --entitlements bgtribes.entitlements \
    --sign "$SIGN_IDENTITY" "$OUT"

# --- ellenőrzés: rajta van-e ténylegesen mindkét entitlement ---
ENTS=$(codesign -d --entitlements - "$OUT" 2>/dev/null)
for key in com.apple.security.cs.debugger com.apple.security.cs.disable-library-validation; do
    if ! grep -q "$key" <<<"$ENTS"; then
        echo "HIBA: hiányzik az entitlement: $key" >&2
        exit 1
    fi
done

echo "kész: $(pwd)/$OUT"
