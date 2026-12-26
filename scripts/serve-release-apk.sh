#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
ANDROID_DIR="$REPO_ROOT/android"
APK_DIR="$ANDROID_DIR/app/build/outputs/apk/release"
SOURCE_APK_PATH="$APK_DIR/app-release.apk"

PORT="${PORT:-8080}"
APK_NAME="${APK_NAME:-saff-awwal-$(date +%d%m%y).apk}"
RUN_PREBUILD=false
SKIP_BUILD=false
NO_SERVE=false

usage() {
  cat <<EOF
Usage: $(basename "$0") [options] [port]

Builds the Android release APK (64-bit ARM phones), renames it, and serves it over the LAN using Python's HTTP server.

Options:
  -n, --name NAME  Output APK filename (default: saff-awwal-DDMMYY.apk; .apk added if omitted)
  --prebuild       Run 'npx expo prebuild --platform android --no-install --no-clean' before building
  --skip-build     Skip Gradle build and serve the existing APK
  --no-serve       Build, rename, and print the download URL without starting the HTTP server
  -p, --port N     Port to bind on (default: 8080, or \$PORT env var)
  -h, --help       Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    -n|--name)
      APK_NAME="${2:?Missing filename after $1}"
      shift 2
      ;;
    --prebuild)
      RUN_PREBUILD=true
      shift
      ;;
    --skip-build)
      SKIP_BUILD=true
      shift
      ;;
    --no-serve)
      NO_SERVE=true
      shift
      ;;
    -p|--port)
      PORT="${2:?Missing port number after $1}"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    [0-9]*)
      PORT="$1"
      shift
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

if [[ ! "$PORT" =~ ^[0-9]+$ ]] || (( PORT < 1 || PORT > 65535 )); then
  echo "Error: Invalid port '$PORT' (must be 1-65535)." >&2
  exit 1
fi

APK_NAME="$(basename "$APK_NAME")"
if [[ -z "$APK_NAME" || "$APK_NAME" == "." || "$APK_NAME" == ".." ]]; then
  echo "Error: Invalid APK filename." >&2
  exit 1
fi
if [[ "$APK_NAME" != *.apk ]]; then
  APK_NAME="${APK_NAME}.apk"
fi
DEST_APK_PATH="$APK_DIR/$APK_NAME"

detect_lan_ip() {
  local ip=""
  if command -v ipconfig >/dev/null 2>&1; then
    for iface in en0 en1 en2; do
      ip="$(ipconfig getifaddr "$iface" 2>/dev/null || true)"
      if [[ -n "$ip" ]]; then
        echo "$ip"
        return 0
      fi
    done
  fi

  if command -v python3 >/dev/null 2>&1; then
    ip="$(python3 - <<'PY' 2>/dev/null || true
import socket
s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
try:
    s.connect(("8.8.8.8", 80))
    print(s.getsockname()[0])
finally:
    s.close()
PY
)"
    if [[ -n "$ip" ]]; then
      echo "$ip"
      return 0
    fi
  fi

  echo "127.0.0.1"
}

if [[ "$SKIP_BUILD" == false ]]; then
  if [[ "$RUN_PREBUILD" == true || ! -d "$ANDROID_DIR" ]]; then
    echo "Running Expo Android prebuild..."
    (cd "$REPO_ROOT" && npx expo prebuild --platform android --no-install --no-clean)
  fi

  echo "Building Android release APK..."
  (cd "$ANDROID_DIR" && ./gradlew :app:assembleRelease --no-daemon --max-workers=4 -PreactNativeArchitectures=arm64-v8a)
fi

if [[ -f "$SOURCE_APK_PATH" && "$SOURCE_APK_PATH" != "$DEST_APK_PATH" ]]; then
  cp -f "$SOURCE_APK_PATH" "$DEST_APK_PATH"
fi

if [[ ! -f "$DEST_APK_PATH" ]]; then
  echo "Error: Release APK not found at $DEST_APK_PATH (or $SOURCE_APK_PATH)" >&2
  exit 1
fi

LAN_IP="$(detect_lan_ip)"
SIZE_HUMAN="$(ls -lh "$DEST_APK_PATH" | awk '{print $5}')"
SHA_SHORT=""
if command -v shasum >/dev/null 2>&1; then
  SHA_SHORT="$(shasum -a 256 "$DEST_APK_PATH" | awk '{print substr($1, 1, 16)}')"
elif command -v sha256sum >/dev/null 2>&1; then
  SHA_SHORT="$(sha256sum "$DEST_APK_PATH" | awk '{print substr($1, 1, 16)}')"
fi

echo ""
echo "APK ready: $DEST_APK_PATH"
echo "Size:      $SIZE_HUMAN${SHA_SHORT:+ | SHA-256: ${SHA_SHORT}...}"
echo "Address:   ${LAN_IP}:${PORT}"
echo "Download:  http://${LAN_IP}:${PORT}/${APK_NAME}"
echo ""

if [[ "$NO_SERVE" == true ]]; then
  exit 0
fi

if ! command -v python3 >/dev/null 2>&1; then
  echo "Error: python3 is required to serve the APK." >&2
  exit 1
fi

if command -v lsof >/dev/null 2>&1 && lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Error: Port $PORT is already in use. Re-run with a different port, e.g.:" >&2
  echo "  $0 $((PORT + 1))" >&2
  exit 1
fi

echo "Serving on http://${LAN_IP}:${PORT}/${APK_NAME} (press Ctrl+C to stop)..."
exec python3 -m http.server "$PORT" --bind 0.0.0.0 --directory "$APK_DIR"
