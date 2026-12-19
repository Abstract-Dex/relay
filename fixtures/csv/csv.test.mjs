import assert from 'node:assert/strict'
import test from 'node:test'
import { csv } from './csv.mjs'

test('quotes commas, double quotes and newlines', () => {
  assert.equal(csv([{key: 'a,b', value: '"one"\ntwo'}]), '"a,b","""one""\ntwo"')
})
