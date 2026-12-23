// Operator-side check for the disposable CSV exercise. Never loaded by Relay.
// Check metadata only. Do not follow links or print paths.
import { lstatSync, readdirSync, realpathSync } from 'node:fs'

const directory = process.argv[2]
const path = /^((?:\/private)?\/tmp\/relay-phase1\.[a-zA-Z0-9]{8})\/(data(?:\.[a-zA-Z0-9]{8})?)\/chains\/([a-f0-9-]{36})$/
const match = path.exec(directory)
function check(condition) {
  if (!condition) throw Error('Unsafe fixture')
}

function verify(name, isDirectory) {
  const stat = lstatSync(name)
  check(stat.uid === process.getuid() && realpathSync(name) === name)
  check(isDirectory ? stat.isDirectory() : stat.isFile() && stat.nlink === 1)
  check((stat.mode & 0o7777) === (isDirectory ? 0o700 : 0o600))
}

try {
  check(process.umask() === 0o077 && match && match[3] === process.env.RELAY_CHAIN_ID)
  const root = match[1]
  const data = root + '/' + match[2]
  for (const dir of [root, data, data + '/chains', directory, directory + '/notes']) verify(dir, true)
  for (const name of readdirSync(directory)) {
    if (name === 'notes') continue
    check(/^(?:[a-f0-9-]{36}\.)?(?:state|previous)\.json$|^[a-f0-9-]{36}\.binding$/.test(name))
    verify(directory + '/' + name, false)
  }
  for (const name of readdirSync(directory + '/notes')) {
    check(/^(?:[a-f0-9-]{36}\.)?[a-f0-9-]{36}\.md$/.test(name))
    verify(directory + '/notes/' + name, false)
  }
} catch {
  console.error('Unable to verify private storage. Leave Relay disabled.')
  process.exitCode = 1
}
