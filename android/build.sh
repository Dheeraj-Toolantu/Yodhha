#!/usr/bin/env bash
# Builds the YODDHA Android app (dist/YODDHA.apk) without Gradle or the full SDK.
# With --web it only assembles the self-contained website into dist/web (used for
# Firebase Hosting) and needs nothing but curl and tar.
#
# Needs: JDK (javac, keytool), aapt, dalvik-exchange (dx), zipalign, apksigner.
# On Ubuntu/Debian:  sudo apt-get install aapt zipalign apksigner dalvik-exchange openjdk-17-jdk
# Downloads once into android/build/cache: android.jar (API 34), three.js 0.170.0, PeerJS 1.5.5, game fonts.
set -euo pipefail
WEB_ONLY=0; [ "${1:-}" = "--web" ] && WEB_ONLY=1
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(dirname "$HERE")"
B="$HERE/build"; C="$B/cache"; OUT="$ROOT/dist"
mkdir -p "$C" "$OUT"
rm -rf "$B/apk" && mkdir -p "$B/apk/obj" "$B/apk/gen" "$B/apk/assets/www"

ANDROID_JAR="${ANDROID_JAR:-$C/android-34.jar}"
if [ "$WEB_ONLY" = 0 ] && [ ! -f "$ANDROID_JAR" ]; then
  echo "Fetching android.jar (API 34)…"
  curl -fsSL -o "$ANDROID_JAR" https://raw.githubusercontent.com/Sable/android-platforms/master/android-34/android.jar
fi
if [ ! -f "$C/three/package/build/three.module.js" ]; then
  echo "Fetching three.js 0.170.0…"
  mkdir -p "$C/three" && (cd "$C/three" && curl -fsSL -o three.tgz https://registry.npmjs.org/three/-/three-0.170.0.tgz && tar xzf three.tgz)
fi
if [ ! -f "$C/peerjs/package/dist/peerjs.min.js" ]; then
  echo "Fetching PeerJS 1.5.5 (internet battles)…"
  mkdir -p "$C/peerjs" && (cd "$C/peerjs" && curl -fsSL -o peerjs.tgz https://registry.npmjs.org/peerjs/-/peerjs-1.5.5.tgz && tar xzf peerjs.tgz)
fi
if [ ! -f "$C/maplibre/package/dist/maplibre-gl.js" ]; then
  echo "Fetching MapLibre GL 5.24.2 (Rann Bhoomi world map)…"
  mkdir -p "$C/maplibre" && (cd "$C/maplibre" && curl -fsSL -o maplibre.tgz https://registry.npmjs.org/maplibre-gl/-/maplibre-gl-5.24.2.tgz && tar xzf maplibre.tgz)
fi
if [ ! -f "$C/fonts/fonts.css" ]; then
  echo "Fetching fonts (Rozha One, Rajdhani — SIL Open Font License)…"
  mkdir -p "$C/fonts"
  curl -fsSL -A "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36" \
    "https://fonts.googleapis.com/css2?family=Rozha+One&family=Rajdhani:wght@500;600;700&display=swap" -o "$C/fonts/remote.css"
  i=0; cp "$C/fonts/remote.css" "$C/fonts/fonts.css"
  for u in $(grep -o 'https://fonts.gstatic.com/[^)]*' "$C/fonts/remote.css"); do
    i=$((i+1)); curl -fsSL -o "$C/fonts/f$i.woff2" "$u"
    sed -i "s#$u#f$i.woff2#" "$C/fonts/fonts.css"
  done
fi

echo "Assembling game assets…"
W="$B/apk/assets/www"
mkdir -p "$W/src" "$W/vendor/three/build" "$W/vendor/three/examples/jsm" "$W/vendor/peerjs" "$W/vendor/maplibre" "$W/fonts"
cp "$C/peerjs/package/dist/peerjs.min.js" "$W/vendor/peerjs/"
cp "$C/maplibre/package/dist/maplibre-gl.js" "$C/maplibre/package/dist/maplibre-gl.css" "$W/vendor/maplibre/"
cp "$ROOT"/src/*.js "$W/src/"
cp "$C/three/package/build/three.module.js" "$W/vendor/three/build/"
for d in postprocessing shaders environments utils; do cp -r "$C/three/package/examples/jsm/$d" "$W/vendor/three/examples/jsm/"; done
cp "$C"/fonts/*.woff2 "$C/fonts/fonts.css" "$W/fonts/"
cp "$ROOT/manifest.webmanifest" "$W/" && mkdir -p "$W/icons" && cp "$ROOT"/icons/*.png "$W/icons/"
# Point the page at the bundled copies instead of the CDN.
sed -e 's#https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js#./vendor/three/build/three.module.js#' \
    -e 's#https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/#./vendor/three/examples/jsm/#' \
    -e 's#<link href="https://fonts.googleapis.com/css2[^"]*" rel="stylesheet">#<link href="./fonts/fonts.css" rel="stylesheet">#' \
    -e '/rel="preconnect"/d' \
    "$ROOT/index.html" > "$W/index.html"
grep -q 'vendor/three/build' "$W/index.html" || { echo "importmap rewrite failed"; exit 1; }
# Stamp script URLs with a build version so browsers never mix cached old modules with a new page.
V="$(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null || date +%s)$(git -C "$ROOT" diff --quiet 2>/dev/null || echo "-$(date +%s)")"
sed -i "s#from '\./\([a-z0-9_-]*\)\.js'#from './\1.js?v=$V'#g" "$W"/src/*.js
sed -i "s#src=\"\./src/main\.js\"#src=\"./src/main.js?v=$V\"#; s#vendor/peerjs/peerjs.min.js#vendor/peerjs/peerjs.min.js?v=$V#" "$W/index.html" "$W/src/net.js"
grep -q "main.js?v=$V" "$W/index.html" || { echo "version stamp failed"; exit 1; }
if [ "$WEB_ONLY" = 1 ]; then
  rm -rf "$OUT/web" && cp -r "$W" "$OUT/web"
  echo "Website ready in $OUT/web ($(du -sh "$OUT/web" | cut -f1))"
  exit 0
fi

echo "Compiling…"
aapt package -f -m -M "$HERE/AndroidManifest.xml" -S "$HERE/res" -I "$ANDROID_JAR" -J "$B/apk/gen" -A "$B/apk/assets" -F "$B/apk/unsigned.apk"
javac -nowarn --release 8 -encoding UTF-8 -classpath "$ANDROID_JAR" -d "$B/apk/obj" $(find "$HERE/src" "$B/apk/gen" -name '*.java') 2>&1 | grep -v '^warning\|^Note\|^1 warning\|options' || true
DX=$(command -v dalvik-exchange || command -v dx)
"$DX" --dex --min-sdk-version=24 --output="$B/apk/classes.dex" "$B/apk/obj"
(cd "$B/apk" && aapt add unsigned.apk classes.dex >/dev/null)
zipalign -f -p 4 "$B/apk/unsigned.apk" "$B/apk/aligned.apk"

KS="${YODDHA_KEYSTORE:-$HERE/yoddha-release.jks}"; KP="${YODDHA_KEYPASS:-yoddha-local}"
if [ ! -f "$KS" ]; then
  echo "Creating signing key $KS (keep it: updates must be signed with the same key)…"
  keytool -genkeypair -keystore "$KS" -storepass "$KP" -keypass "$KP" -alias yoddha -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=YODDHA, O=YODDHA" >/dev/null
fi
apksigner sign --ks "$KS" --ks-pass "pass:$KP" --ks-key-alias yoddha --out "$OUT/YODDHA.apk" "$B/apk/aligned.apk"
apksigner verify "$OUT/YODDHA.apk"
echo "Built $OUT/YODDHA.apk ($(du -h "$OUT/YODDHA.apk" | cut -f1))"
