import test from 'node:test'
import assert from 'node:assert/strict'
import { csv } from './csv.mjs'
import { rows } from './rows.mjs'

assert.ok(['regression', 'fix'].includes(process.argv[2]))
console.log('Synthetic padding for this milestone only')
for (let i = 0; i < 160; i++) console.log('0123456789'.repeat(10))
await import('./csv.test.mjs')
test('milestone order', () => assert.equal(csv(rows), 'b,first\n,empty\nb,second\na,last'))
