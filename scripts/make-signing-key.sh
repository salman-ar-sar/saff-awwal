#!/usr/bin/env bash
# Makes the key that signs releases, once, and gives it to GitHub's "release" environment. Needs keytool, openssl and gh.
# Run again to send the same key to GitHub again. It never replaces a key.
set -euo pipefail
umask 077
cd "$(dirname "${BASH_SOURCE[0]}")/.."
DIR="${KEY_DIR:-$HOME/keys/saff-awwal}"; KEY="$DIR/saff-awwal.jks"; PASS="$DIR/password.txt"
REPO="${REPO:-$(node -p "require('./package.json').repository.replace('github:','')")}"

if [[ -f "$KEY" && -f "$PASS" ]]; then
  echo "Using the key in $DIR"
elif [[ -e "$KEY" || -e "$PASS" ]]; then
  echo "Only one of $KEY and $PASS exists. Restore the other from your copy." >&2; exit 1
else
  mkdir -p "$DIR"
  openssl rand -hex 24 > "$PASS"
  keytool -genkeypair -keystore "$KEY" -storetype PKCS12 -alias saffawwal -keyalg RSA -keysize 4096 -validity 10000 \
    -dname "CN=Saff Awwal" -storepass:file "$PASS"
fi
keytool -list -v -keystore "$KEY" -storepass:file "$PASS" -alias saffawwal | grep 'SHA256:'

[[ "${1:-}" == --local ]] && exit 0
# Only tags that start with v may use this environment.
gh api -X PUT "repos/$REPO/environments/release" --input - >/dev/null <<<'{"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}'
if ! gh api "repos/$REPO/environments/release/deployment-branch-policies" --jq '.branch_policies[].name' | grep -qx 'v\*'; then
  gh api -X POST "repos/$REPO/environments/release/deployment-branch-policies" -f name='v*' -f type=tag >/dev/null
fi
base64 < "$KEY" | tr -d '\n' | gh secret set SIGNING_KEY --env release --repo "$REPO"
tr -d '\n' < "$PASS" | gh secret set SIGNING_PASSWORD --env release --repo "$REPO"
echo "Done. Now keep two copies of $DIR away from this computer. If it is lost, nobody can update the app."
