#!/bin/bash
# A bgtribes helper mellé csomagolt HearthMirror.framework frissítése (macOS).
#
# Elsődleges forrás a HSTracker nyilvános GitHub-kiadása (HearthSim/HSTracker, HSTracker.app.zip),
# így nem függünk telepített HSTrackertől. Csak akkor tölt le, ha a GitHubon újabb kiadás van, mint
# a meglévő másolat (hearthmirror/VERSION). Ha a letöltés nem megy: a meglévő másolat marad, ennek
# híján a telepített HSTrackerből másol.
#
# Használat:  ./update-hearthmirror.sh [--from <HSTracker.app vagy HearthMirror.framework>]
# Az eredmény: native/macos/hearthmirror/HearthMirror.framework  (a .gitignore-ban)

set -euo pipefail
cd "$(dirname "$0")"

DEST=hearthmirror
FRAMEWORK_IN_APP=HSTracker.app/Contents/Frameworks/HearthMirror.framework
INSTALLED=/Applications/$FRAMEWORK_IN_APP

install_framework() {   # $1 = forrás framework, $2 = verziócímke
    rm -rf "$DEST"
    mkdir -p "$DEST"
    ditto "$1" "$DEST/HearthMirror.framework"   # a ditto megtartja a framework szimlinkjeit
    echo "$2" > "$DEST/VERSION"
    codesign --verify "$DEST/HearthMirror.framework"
    echo "HearthMirror frissítve: $2 -> $(pwd)/$DEST"
}

if [ "${1:-}" = "--from" ]; then
    SRC=${2:?"--from után add meg a HSTracker.app vagy a HearthMirror.framework útvonalát"}
    [ -d "$SRC/Contents/Frameworks/HearthMirror.framework" ] && SRC="$SRC/Contents/Frameworks/HearthMirror.framework"
    install_framework "$SRC" "local:$SRC"
    exit 0
fi

have_copy() { [ -f "$DEST/HearthMirror.framework/HearthMirror" ]; }

# letöltési hiba: meglévő másolat > telepített HSTracker; egyik nélkül nincs memóriaolvasás
give_up() {
    if have_copy; then
        echo "FIGYELEM: $1 — a meglévő HearthMirror marad ($(cat "$DEST/VERSION" 2>/dev/null))" >&2
        exit 0
    fi
    if [ -d "$INSTALLED" ]; then
        echo "FIGYELEM: $1 — a telepített HSTrackerből másolom" >&2
        install_framework "$INSTALLED" "local:$INSTALLED"
        exit 0
    fi
    echo "HIBA: $1, és nincs se meglévő másolat, se telepített HSTracker." >&2
    exit 1
}

RELEASE=$(curl -fsSL https://api.github.com/repos/HearthSim/HSTracker/releases/latest) \
    || give_up "a GitHub-kiadás nem kérdezhető le"
read -r TAG URL < <(python3 -c '
import json, sys
r = json.load(sys.stdin)
url = next((a["browser_download_url"] for a in r.get("assets", []) if a["name"] == "HSTracker.app.zip"), "")
print(r.get("tag_name", ""), url)' <<<"$RELEASE")
[ -n "$TAG" ] && [ -n "$URL" ] || give_up "a kiadásban nincs HSTracker.app.zip"

if have_copy && [ "$(cat "$DEST/VERSION" 2>/dev/null)" = "HSTracker $TAG" ]; then
    echo "HearthMirror naprakész (HSTracker $TAG)"
    exit 0
fi

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
echo "letöltés: HSTracker $TAG..."
curl -fsSL -o "$TMP/hstracker.zip" "$URL" || give_up "a letöltés nem sikerült"
# a 70 MB-os appból csak a framework kell
unzip -q "$TMP/hstracker.zip" "$FRAMEWORK_IN_APP/*" -d "$TMP" || give_up "a csomagban nincs HearthMirror.framework"
install_framework "$TMP/$FRAMEWORK_IN_APP" "HSTracker $TAG"
