import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import test from 'node:test'
import sample from '../fixtures/A.nym.json' with { type: 'json' }
import { DISPERSE, TOKEN } from '../core/index.ts'
import { instrument, isolationPair } from '../scripts/isolation.ts'

// Offline. Only the test clock moves to the time of the saved finalized head.
function replay(split = false, corrupt = false) {
  const digests: string[] = []
  async function rpc(method: string, params: unknown[]) {
    const body = JSON.stringify({ method, params })
    digests.push(corrupt ? 'changed' : createHash('sha256').update(body).digest('hex'))
    switch (method) {
      case 'eth_chainId':
        return sample.chainId
      case 'eth_getTransactionDataAndReceipt':
        if (split) throw Object.assign(Error('Fixture fallback'), { code: -32601 })
        return { txData: sample.txData, receipt: sample.receipt }
      case 'eth_getTransactionByHash':
        return sample.txData
      case 'eth_getTransactionReceipt':
        return sample.receipt
      case 'eth_getBlockByNumber':
        return params[0] === 'finalized' ? sample.finalizedHead : sample.inclusionBlock
      case 'eth_getCode':
        return params[0] === DISPERSE
          ? sample.disperseCode
          : params[0] === TOKEN
            ? sample.tokenCode
            : sample.payerCode
      case 'eth_call':
        return sample.decimals
      default:
        throw Error('Unknown replay call')
    }
  }
  return { rpc, digests: () => digests }
}

for (const split of [false, true]) {
  test(`offline roster isolation using ${split ? 'explicit method fallback' : 'combined receipt'}`, async (t) => {
    t.mock.method(Date, 'now', () => Number(BigInt(sample.finalizedHead.timestamp)) * 1000)
    const report = await isolationPair(replay(split))
    assert.equal(report.sameRequests, true)
    assert.equal(report.decisionsDiffer, true)
    assert.equal(report.equalTotal, true)
    assert.deepEqual(
      report.results.map((row) => row.decision),
      ['match', 'hold'],
    )
    assert.deepEqual(
      report.results.map((row) => row.differences),
      [[], ['wallet']],
    )
    assert.deepEqual(
      report.results.map((row) => row.dispatches),
      split ? [10, 10] : [8, 8],
    )
    assert.doesNotMatch(JSON.stringify(report), /0x[a-f0-9]{40}|[a-f0-9]{36}|reference,recipient,amount/i)
  })
}

test('negative controls stop a canary and an extra field before dispatch', async () => {
  const label = randomBytes(18).toString('hex')
  let sent = 0
  const tap = instrument(async () => {
    sent++
  }, [label])
  await assert.rejects(tap.checked('eth_getTransactionByHash', [sample.txData.hash, { label }]), /Canary/)
  await assert.rejects(tap.checked('eth_getTransactionByHash', [sample.txData.hash, 0]), /Unexpected/)
  assert.equal(sent, 0)
  assert.deepEqual(tap.sent, [])
})

test('an altered dispatch digest invalidates the comparison', async (t) => {
  t.mock.method(Date, 'now', () => Number(BigInt(sample.finalizedHead.timestamp)) * 1000)
  await assert.rejects(isolationPair(replay(false, true)), /dispatch mismatch/)
})
