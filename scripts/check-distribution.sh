#!/bin/sh
# Offline operator test. No user configuration, remote repository or model calls.
set -eu
# Drop inherited Git overrides, credentials and Claude configuration before setup.
if [ "${1-}" != --isolated ]; then
  exec env -i PATH="$PATH" sh "$0" --isolated
fi
umask 077
cd "$(dirname "$0")/.."
repo=$(pwd -P)
case $(uname -s) in
  Darwin) tmp=/private/tmp ;;
  Linux) tmp=/tmp ;;
  *) echo "Use macOS or Linux" >&2; exit 1 ;;
esac
trial=$(mktemp -d "$tmp/relay-phase1.XXXXXXXX")
trap 'rm -rf -- "$trial"' EXIT
trap 'exit 1' HUP INT TERM

# Run every host and Git operation with an empty home and process-local settings.
export HOME="$trial/home" CLAUDE_CONFIG_DIR="$trial/upgrade-profile"
mkdir "$HOME" "$CLAUDE_CONFIG_DIR"
export CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 DISABLE_AUTOUPDATER=1
export GIT_ALLOW_PROTOCOL=file GIT_TERMINAL_PROMPT=0
export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0="url.file://$trial/catalog.insteadOf"
export GIT_CONFIG_VALUE_0=https://example.invalid/relay.git
market=abstract-dex-relay
id=relay@$market
node scripts/stage-marketplace.mjs "$trial/candidate"
cd "$trial"
node - "$(claude --version)" <<'JS'
const host = process.argv[2].split(' ')[0]
const versions = require('./candidate/core/.claude-plugin/plugin.json').engines['claude-code']
if (!versions.split(' || ').includes(host)) throw Error('Expected Claude Code ' + versions)
JS
claude plugin validate candidate --strict >catalog-check.log
claude plugin validate candidate/core --strict >package-check.log
echo "Candidate and catalog passed strict validation"

# A local Git clone exercises the cache path. A directory marketplace loads
# directly from the checkout and would not test a real version change.
cp -R candidate catalog
manifest=core/.claude-plugin/plugin.json
version=$(node -p "require('./candidate/$manifest').version")
node - "$manifest" <<'JS'
const fs = require('node:fs')
const path = './catalog/' + process.argv[2]
const pkg = require(path)
pkg.version = '0.0.0-fixture.1'
fs.writeFileSync(path, JSON.stringify(pkg))
JS
echo 'Old fixture revision' >>catalog/core/README.md
git -C catalog init -q -b main
snapshot() {
  git -C catalog add -- .
  git -C catalog -c user.name=Fixture -c user.email=fixture@example.invalid \
    -c commit.gpgsign=false commit -qm "$1"
}
snapshot initial
state() {
  claude plugin list --json >inventory.json
  node - "$id" "$1" "$2" <<'JS'
const assert = require('node:assert/strict')
const [id, version, enabled] = process.argv.slice(2)
const entries = require('./inventory.json').filter(p => p.id === id)
if (enabled === 'absent') assert.equal(entries.length, 0)
else {
  assert.equal(entries.length, 1)
  const [plugin] = entries
  assert.equal(plugin.enabled, enabled === 'true')
  assert.equal(plugin.version, version)
  assert.equal(plugin.scope, 'user')
  assert.equal(plugin.readFromFolder, undefined)
}
JS
}
state '' absent
claude plugin marketplace add "$GIT_CONFIG_VALUE_0" --json >add.log
claude plugin install "$id" --json >install.log
state 0.0.0-fixture.1 true
cp "candidate/$manifest" "catalog/$manifest"
cp candidate/core/README.md catalog/core/README.md
snapshot candidate
claude plugin marketplace update "$market" >refresh.log 2>&1
claude plugin update "$id" --json >update.log
state "$version" true
cache=$(node -p "require('./inventory.json').find(p => p.id === '$id').installPath")
diff -qr -x .in_use candidate/core "$cache"
echo "Version update matched the staged package"
claude plugin uninstall "$id" --json >remove-old.log
state '' absent
claude plugin marketplace remove "$market" >forget-old.log

# A second profile must install the candidate without an earlier version.
export CLAUDE_CONFIG_DIR="$trial/clean-profile"
mkdir "$CLAUDE_CONFIG_DIR"
state '' absent
claude plugin marketplace add "$GIT_CONFIG_VALUE_0" --json >add-clean.log
claude plugin install "$id" --json >install-clean.log
state "$version" true
cache=$(node -p "require('./inventory.json').find(p => p.id === '$id').installPath")
diff -qr -x .in_use candidate/core "$cache"
echo "Fresh install matched the staged package"
claude plugin disable "$id" --json >disable.log
state "$version" false
claude plugin enable "$id" --json >enable.log
state "$version" true
echo "Disable and re-enable verified in fresh CLI processes"

# Execute the simulator against a copy of the installed bytes. Keep tests
# and generated declarations out of the distributed plugin and its cache.
cp -R "$cache" test-copy
cp -R "$repo/core/tests" test-copy/tests
claude plugin test test-copy >tests.log 2>&1
grep -q 'A to B to C: two saves' tests.log
tail -n 3 tests.log
(cd "$repo/fixtures/csv" && node --test >"$trial/baseline.log")
echo "Unmodified CSV fixture baseline passed"

# Only these two inert markers stand in for retained Relay data.
RELAY_CHAIN_ID=$(node -p "require('node:crypto').randomUUID()")
export RELAY_CHAIN_ID
chain="$trial/data/chains/$RELAY_CHAIN_ID"
mkdir -p "$chain/notes"
printf 'synthetic' >"$chain/state.json"
printf 'synthetic' >"$chain/notes/$RELAY_CHAIN_ID.md"
node "$repo/fixtures/check-storage.mjs" "$chain"
claude plugin uninstall "$id" --json >remove.log
state '' absent
claude plugin marketplace list --json >markets.json
node -e "require('node:assert')(require('./markets.json').some(m => m.name === '$market'))"
claude plugin marketplace remove "$market" >forget.log
claude plugin marketplace list --json >markets.json
node -e "require('node:assert')(!require('./markets.json').some(m => m.name === '$market'))"
node "$repo/fixtures/check-storage.mjs" "$chain"
test "$(cat "$chain/state.json")" = synthetic
test "$(cat "$chain/notes/$RELAY_CHAIN_ID.md")" = synthetic
echo "Uninstall and catalog removal left both external markers intact"
if test -f "$cache/$manifest"; then echo "Inactive plugin cache still present"; fi
rm "$chain/state.json" "$chain/notes/$RELAY_CHAIN_ID.md"
rmdir "$chain/notes" "$chain" "$trial/data/chains" "$trial/data"
test ! -e "$trial/data"
echo "Removed only the synthetic data and verified its absence"
