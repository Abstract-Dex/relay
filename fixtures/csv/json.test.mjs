import assert from 'node:assert/strict'
import test from 'node:test'
import { json } from './json.mjs'
import { rows } from './rows.mjs'

test('JSON preserves every row and its fields', () => {
  assert.deepEqual(JSON.parse(json(rows)), rows)
})
