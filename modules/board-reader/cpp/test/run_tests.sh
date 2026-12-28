#!/bin/bash
# Builds and tests the board reader on a Mac. Nothing is written to the repo.
#   run_tests.sh             everything, default seed
#   run_tests.sh --seeds 20  also reads every photo with seeds 1..20 and reports how stable the result is
#   run_tests.sh --ndk       also compiles for Android arm64
# The photos are not public. Set BOARD_PHOTOS to a folder with photos/ and the truth files, or that part is skipped.
set -euo pipefail
cd "$(dirname "$0")/.."
SEEDS=1 NDK=0
while [ $# -gt 0 ]; do case $1 in
  --seeds) SEEDS=$2; shift 2;; --ndk) NDK=1; shift;; *) echo "unknown option $1"; exit 2;;
esac; done
W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
export W SEEDS
LIB="image_ops.cpp digits.cpp layout.cpp board_reader.cpp"
FLAGS="-std=c++17 -Wall -Wextra -Werror"
SAN="-O2 -g -fsanitize=address,undefined -fno-sanitize-recover=all"

echo "== build"
{ for f in $LIB test/photo_tool.cpp; do echo "clang++ $FLAGS -O2 -c $f -o $W/$(basename $f).o"; done
  for f in $LIB test/unit_tests.cpp; do echo "clang++ $FLAGS $SAN -c $f -o $W/$(basename $f).san.o"; done
  [ $NDK = 0 ] || for f in $LIB; do
    echo "${ANDROID_NDK:-$HOME/Library/Android/sdk/ndk/27.1.12297006}/toolchains/llvm/prebuilt/darwin-x86_64/bin/clang++ --target=aarch64-linux-android29 $FLAGS -O2 -fPIC -c $f -o $W/$(basename $f).ndk.o"
  done; } > "$W/jobs"
tr '\n' '\0' < "$W/jobs" | xargs -0 -P4 -n1 sh -c 'exec $0'
clang++ "$W"/*.cpp.o -framework CoreGraphics -framework ImageIO -framework CoreFoundation -o "$W/photo_tool"
clang++ -fsanitize=address,undefined "$W"/*.san.o -o "$W/unit_tests"
[ $NDK = 0 ] || { echo "== Android arm64 build ok"; file "$W/board_reader.cpp.ndk.o" | sed 's/.*: //'; }

echo "== unit tests (address and undefined-behaviour sanitizers)"
printf '%s\n' layout ops junk board | xargs -P4 -n1 sh -c '"$W/unit_tests" $0 > "$W/unit.$0" 2>&1 || touch "$W/unit_failed"'
cat "$W"/unit.*
[ ! -e "$W/unit_failed" ] || exit 1

echo "== photos"
[ -n "${BOARD_PHOTOS:-}" ] || { echo "skipped: BOARD_PHOTOS is not set"; exit 0; }
ls "$BOARD_PHOTOS"/photos/*.jpg | xargs -P3 -n1 sh -c '"$W/photo_tool" --seeds 1 $SEEDS "$0" > "$W/out.$(basename "$0")"'
python3 -B test/score.py "$BOARD_PHOTOS" "$W"/out.*
