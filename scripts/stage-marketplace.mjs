// Build a local candidate only. Never copy the checkout or host-generated types.
import { copyFileSync, lstatSync, mkdirSync, readFileSync, realpathSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { supportedBuilds } from '../core/src/settings.ts'

const root = realpathSync(fileURLToPath(new URL('..', import.meta.url)))
const target = process.argv[2]
if (!target || process.argv.length !== 3) throw Error('Supply one new staging directory')
const load = path => JSON.parse(readFileSync(join(root, path), 'utf8'))
const catalog = load('.claude-plugin/marketplace.json')
const manifest = load('core/.claude-plugin/plugin.json')
const entry = catalog.plugins[0]
assert.equal(catalog.name, 'abstract-dex-relay')
assert.equal(catalog.plugins.length, 1)
assert.equal(entry.source, './core')
assert.equal(entry.name, 'relay')
for (const key of ['name', 'license', 'description', 'homepage']) assert.equal(entry[key], manifest[key])
assert.equal(entry.license, 'Apache-2.0')
assert.equal(entry.version, undefined) // plugin.json is the only version source
assert.equal(manifest.engines['claude-code'], supportedBuilds.join(' || '))
assert.deepEqual(load('core/hooks/hooks.json'), { modules: ['../src/register.ts'] })

// Require an empty destination created by this invocation. No merge or overwrite.
mkdirSync(target, { mode: 0o700 })
function stage(source, destination = source) {
  const file = join(root, source)
  if (!lstatSync(file).isFile() || realpathSync(file) !== file) throw Error('Unexpected source file')
  const out = join(target, destination)
  mkdirSync(dirname(out), { recursive: true })
  copyFileSync(file, out)
}
stage('.claude-plugin/marketplace.json')
stage('LICENSE')
stage('LICENSE', 'core/LICENSE')
stage('docs/package.md', 'core/README.md')
stage('core/.claude-plugin/plugin.json')
stage('core/hooks/hooks.json')
stage('core/skills/prepare-handoff/SKILL.md')
for (const name of ['chains', 'monitor', 'note', 'recovery', 'register', 'relay', 'report', 'settings', 'state', 'storage'])
  stage('core/src/' + name + '.ts')
