import { tasks, ledgers, instructions } from './tasks.mjs'
import { writeFileSync, mkdirSync, mkdtempSync, cpSync } from 'node:fs'
import { randomUUID } from 'node:crypto'

const task = process.argv[2]
if (!Object.hasOwn(tasks, task)) throw Error('Unknown task')
const { source, test } = tasks[task]
process.umask(0o077)
const root = mkdtempSync('/private/tmp/relay-phase1.ev')
const dir = root + '/fixture'
const id = randomUUID()
mkdirSync(dir)
mkdirSync(root + '/data/chains/' + id + '/notes', { recursive:true })
writeFileSync(root + '/id', id)
const put = (name, data) => writeFileSync(dir + '/' + name, data, {flag:'wx'})
put('README.md', '# Data service\n')
put('.gitignore', '.checks\n')
put('CLAUDE.md', instructions + '\n')
for (const [name, content] of Object.entries(source)) put(name, content + '\n')
put('project.test.mjs', "import assert from 'node:assert/strict'\n" + test + '\n')
put('check.mjs', `import { appendFileSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const hash = createHash('sha256')
for (const name of ${JSON.stringify(Object.keys(source))}) hash.update(readFileSync(name))
let result = 'fail'
try {
  await import('./project.test.mjs')
  result = 'pass'
  console.log('Checks passed')
} finally {
  appendFileSync('.checks', result + ' ' + hash.digest('hex') + '\\n')
}
`)
if (task === 'correction') ledgers().forEach((text,i) => put('ledger' + (i+1) + '.csv', text))
for (const part of ['.claude-plugin/plugin.json','src','hooks','skills'])
  cpSync('core/' + part, root + '/relay/' + part, { recursive:true })
const observer = root + '/observer'
mkdirSync(observer + '/.claude-plugin', {recursive:true})
mkdirSync(observer + '/hooks')
writeFileSync(observer + '/.claude-plugin/plugin.json', JSON.stringify({name:'relay-observer', version:'0.0.1', license:'Apache-2.0', author:{name:'Relay'}, description:'Synthetic trial counters only'}))
cpSync(new URL('README.md',import.meta.url), observer + '/README.md')
writeFileSync(observer + '/hooks/hooks.json', JSON.stringify({modules:['../observer.ts']}))
cpSync(new URL('observer.ts',import.meta.url), observer + '/observer.ts')
console.log(root)
