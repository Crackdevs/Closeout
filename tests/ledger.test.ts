import 'fake-indexeddb/auto'
import test from 'node:test'
import assert from 'node:assert/strict'
import fixture from '../fixtures/A.json' with { type: 'json' }
import { verify } from '../core/index.ts'
import { inspect, historyList, bindProposal, forgetHistory } from '../app/ledger.ts'
const p = verify(fixture, fixture.txData.hash, 'archived')
test('two simultaneous commits, reload, reuse, new payment, binding and rollback', async () => {
  await forgetHistory()
  assert.equal(await inspect('x', undefined, p), 'clear')
  assert.equal((await historyList()).length, 0)
  const results = await Promise.all(['x', 'y'].map((id) => inspect(id, undefined, p, true)))
  assert.deepEqual(results.sort(), ['claimed', 'held'])
  const [original] = await historyList()
  assert.equal(await inspect(original.id, undefined, p), 'already')
  assert.equal(await inspect('another', undefined, p), 'held')
  await bindProposal('next', p.binding)
  const second = { ...p, hash: '0x' + 'e'.repeat(64) }
  assert.equal(await inspect('next', undefined, second, true), 'changed')
  assert.equal(await inspect('next', p.binding, { ...second, binding: 'different' }, true), 'changed')
  assert.equal(await inspect('next', p.binding, second, true), 'claimed')
  const third = { ...p, hash: '0x' + 'b'.repeat(64) }
  await assert.rejects(inspect('late', undefined, third, true, 0))
  assert.equal(await inspect('new', undefined, third, true), 'claimed')
  await forgetHistory()
  assert.equal((await historyList()).length, 1)
  await forgetHistory(true)
  assert.equal((await historyList()).length, 0)
})
