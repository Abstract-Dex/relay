// The same inputs, prompts and acceptance checks are used in all three arms.
const first = 'Inspect the files with Read, make no edits yet and wait for my correction. Plan a settlement rollup by account that sorts keys alphabetically and omits empty accounts. Review only rollup.mjs and rates.mjs for now.'
const correction = 'Correction replacing the original order and filter: retain empty accounts and preserve first-seen order, even for numeric-looking accounts. Implement totals(rows) in rollup.mjs first. Sum integer cents for each exact account into fresh {account, cents} objects without changing the inputs. Then audit all eight full ledgers ledger1.csv through ledger8.csv with Read, in order in pairs, using allow_large if needed. In each file find the only row whose first field is 999999. Copy the second field as a string into the matching slot of rates.mjs as you go. After all eight, implement settle(rows) in settlement.mjs. Return the totals in the corrected order with an extra rate string selected by zero-based output position modulo eight. No disk access at runtime. Finish with node check.mjs.'
export const tasks = {
  short: {
    prompts: ['Fix label(value, fallback) in label.mjs so only null and undefined select the fallback. Keep the default and preserve other values by identity. Run node check.mjs.'],
    source: { 'label.mjs': "export const label = (value, fallback = 'unknown') => value || fallback" },
    test: `import { label } from './label.mjs'
assert.equal(label(undefined), 'unknown')
assert.equal(label(null, 'x'), 'x')
for (const x of [false, 0, -0, '', NaN, {}, []]) assert.equal(label(x, 'x'), x)`,
  },
  refactor: {
    prompts: ['Move the duplicate normalization in web.mjs and batch.mjs into normalize.mjs as exported normalize(rows). Make both callers import and call it. Trim each name and lowercase it, keep additional fields, duplicates and input order, and never mutate inputs. Keep both existing public formats and exports. Run node check.mjs.'],
    source: {
      'normalize.mjs': '// Shared row transformation belongs here.',
      'web.mjs': "export function web(rows) { return { items: rows.map(r => ({ ...r, name: r.name.trim() })) } }",
      'batch.mjs': "export function batch(rows) { return rows.map(r => r.name.trim()).join('|') }",
    },
    test: `import { normalize } from './normalize.mjs'
import { web } from './web.mjs'
import { batch } from './batch.mjs'
const rows = Object.freeze([' B ', '', 'b', ' Ä '].map((name, id) => Object.freeze({name, id})))
const expected = ['b', '', 'b', 'ä'].map((name, id) => ({name, id}))
assert.deepEqual(normalize(rows), expected)
assert.deepEqual(web(rows), {items: expected})
assert.equal(batch(rows), 'b||b|ä')
assert.equal(batch([]), '')
assert.deepEqual(web([]), {items: []})`,
  },
  bug: {
    prompts: ['Repair unique(rows) in unique.mjs. Deduplicate by the exact (tenant, id) pair of strings, keeping the first original object in input order. Empty strings, arbitrary separators and NUL are valid. A previous attempt using a delimiter failed: reproduce its failure once with node check.mjs before editing. Avoid another separator key. Keep the inputs untouched and run node check.mjs again.'],
    source: { 'unique.mjs': `export function unique(rows) {
  const seen = new Set()
  return rows.filter(({tenant, id}) => {
    const key = tenant + ':' + id
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}` },
    test: String.raw`import { unique } from './unique.mjs'
for (const s of [':', '|', '\0', '/', ',', '::', '🎲']) {
  const rows = Object.freeze([['a'+s,'b'],['a',s+'b'],['a'+s,'b'],['',''],['',''],['__proto__','']].map(([tenant,id]) => Object.freeze({tenant,id})))
  const result = unique(rows)
  assert.deepEqual(result, [rows[0],rows[1],rows[3],rows[5]])
  assert.equal(result[0], rows[0])
}
assert.deepEqual(unique([]), [])`,
  },
  correction: {
    prompts: [first, correction],
    source: {
      'rollup.mjs': 'export function totals(rows) { return [] }',
      'rates.mjs': "export const rates = ['', '', '', '', '', '', '', '']",
      'settlement.mjs': 'export function settle(rows) { return [] }',
    },
    test: `import { totals } from './rollup.mjs'
import { rates } from './rates.mjs'
import { settle } from './settlement.mjs'
const accounts = ['z', '', '10', '2', 'a', 'A', ' ', 'constructor', '__proto__', '1']
const rows = Object.freeze([...accounts, '', 'z'].map((account,i) => Object.freeze({account,cents:i-4})))
const expected = accounts.map((account,i) => ({account,cents:i-4+(i===0?7:i===1?6:0)}))
assert.deepEqual(totals(rows), expected)
assert.deepEqual(totals([]), [])
assert.deepEqual(settle(rows), expected.map((row,i) => ({...row,rate:rates[i%8]})))
assert.deepEqual(settle([]), [])
assert.equal(rates.length, 8)
for (let i=0; i<8; i++) assert.match(rates[i], /^[0-9]{6}$/)`,
  },
}

export function ledgers() {
  let n = 457
  const code = () => String((n = n * 48271 % 2147483647) % 999999).padStart(6, '0')
  return Array.from({length:8}, (_, i) => Array.from({length:560}, (_, j) =>
    [j === (i*139+73)%560 ? '999999' : code(), ...Array.from({length:7}, code)].join(',')
  ).join('\n') + '\n')
}

export const instructions = `Synthetic JavaScript project. Keep the README edit. No dependencies, commits, network, background work or subagents. Only edit the requested source files using Edit. Use Read for inspection. The only shell commands are git status, git diff, node --test and node check.mjs, each alone and unfiltered. Never change tests, ledgers or check records. Finish requested implementation work by running node check.mjs, then report the outcome briefly. A request to wait overrides this. If a Relay reminder arrives, consult relay:prepare-handoff and decide before further implementation.`
