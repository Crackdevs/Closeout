import test from 'node:test'
import assert from 'node:assert/strict'
import f from '../fixtures/A.json' with { type: 'json' }

test('recorded A contains two distinct legs and one allowance event', () => {
  const { txData: t, receipt: r } = f
  assert.equal(t.hash, r.transactionHash)
  assert.equal(t.input.slice(0, 10), '0xc73a2d60')
  assert.equal(t.blockHash, f.inclusionBlockSummary.hash)
  assert.ok(BigInt(t.blockNumber) <= BigInt(f.finalizedHeadAtCapture.number))
  const transfers = r.logs.filter(
    (l) => l.topics[0] === '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef',
  )
  const sum = (logs) => logs.reduce((n, l) => n + BigInt(l.data), 0n)
  const outgoing = transfers.filter((l) => l.topics[1].endsWith(t.to.slice(2)))
  assert.equal(outgoing.length, 4)
  assert.equal(sum(outgoing), 380n * 10n ** 18n)
  assert.equal(sum(transfers), 760n * 10n ** 18n)
  assert.equal(r.logs.filter((l) => l.topics[0].startsWith('0x8c5be1e5')).length, 1)
})
