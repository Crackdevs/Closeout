import assert from 'node:assert/strict'
import test from 'node:test'
import { DISPERSE, TOKEN, verify, verifySignature } from '../core/index.ts'
import sample from '../fixtures/A.nym.json' with { type: 'json' }
import { fixtures } from '../network/public.ts'
import { retrieve, validHash, type Stage } from '../network/rpc.ts'

const { txData, receipt, inclusionBlock, finalizedHead } = sample
const hash = fixtures.A
const combined = 'eth_getTransactionDataAndReceipt'
type Call = [string, unknown[]]
const start: Call[] = [
  ['eth_chainId', []],
  [combined, [hash]],
]
const split: Call[] = [
  ['eth_getTransactionByHash', [hash]],
  ['eth_getTransactionReceipt', [hash]],
]
const head: Call[] = [
  ['eth_getBlockByNumber', [txData.blockNumber, false]],
  ['eth_getBlockByNumber', ['finalized', false]],
]
const state: Call[] = [
  ['eth_getCode', [txData.from, 'latest']],
  ['eth_getCode', [DISPERSE, 'latest']],
  ['eth_getCode', [TOKEN, 'latest']],
  ['eth_call', [{ to: TOKEN, data: '0x313ce567' }, 'latest']],
]
const unavailable = Object.assign(Error('Not implemented'), { code: -32601 })
const timeout = Object.assign(Error('Timed out'), { code: 'ETIMEDOUT' })

function reader(responses: unknown[], target = hash) {
  const stages: Stage[] = []
  const calls: Call[] = []
  const task = retrieve(
    target,
    async (method, params) => {
      const item = responses[calls.length]
      calls.push([method, params])
      if (item instanceof Error) throw item
      return item
    },
    (stage) => stages.push(stage),
  )
  return { calls, stages, task }
}

test('invalid external hashes produce neither progress nor an RPC call', async () => {
  for (const target of [
    '',
    hash.slice(0, -1),
    `${hash}0`,
    hash.replace('0x', '0X'),
    ` ${hash}`,
    `${hash}\n`,
    'https://localhost/',
  ]) {
    assert.equal(validHash(target), false)
    const { calls, stages, task } = reader([], target)
    await assert.rejects(task, /Invalid hash/)
    assert.deepEqual(calls, [])
    assert.deepEqual(stages, [])
  }
  for (const invalid of [null, 1, { hash }, [hash]]) assert.equal(validHash(invalid), false)
})

test('wrong chain, malformed response and timeout stop before fallback or state lookups', async () => {
  for (const chain of ['0x1', '0x038', '56', 56, null, timeout]) {
    const { calls, stages, task } = reader([chain])
    await assert.rejects(task)
    assert.deepEqual(calls, start.slice(0, 1))
    assert.deepEqual(stages, ['Reading transaction'])
  }
  const wrong = { ...txData, hash: fixtures.B }
  const nonstandard = [
    timeout,
    Object.assign(Error('Invalid params'), { code: -32602 }),
    Object.assign(Error('String error'), { code: '-32601' }),
    { error: { code: -32601 } },
    { code: -32601 },
    null,
    undefined,
    [txData, receipt],
    { transaction: txData, receipt },
    { txData, receipt: null },
    { txData: wrong, receipt },
    { txData, receipt: { ...receipt, transactionHash: fixtures.D } },
    { txData: { ...txData, from: 'not an address' }, receipt },
    { txData, receipt: { ...receipt, blockHash: fixtures.C } },
    { txData, receipt: { ...receipt, blockNumber: '0x1' } },
    { txData: { ...txData, blockNumber: 'latest' }, receipt: { ...receipt, blockNumber: 'latest' } },
  ]
  for (const value of nonstandard) {
    const { calls, stages, task } = reader(['0x38', value])
    await assert.rejects(task)
    assert.deepEqual(calls, start)
    assert.deepEqual(stages, ['Reading transaction'])
  }
})

test('explicit method absence allows only split reads on the same injected provider', async () => {
  for (const fail of [
    [timeout, receipt],
    [txData, timeout],
    [txData, null],
    [null, receipt],
    [unavailable, unavailable],
  ]) {
    const { calls, stages, task } = reader(['0x38', unavailable, ...fail])
    await assert.rejects(task)
    assert.deepEqual(calls, [...start, ...split])
    assert.deepEqual(stages, ['Reading transaction'])
  }
})

test('missing blocks and stale, malformed or future heads stop before metadata lookups', async (t) => {
  const instant = Number(BigInt(finalizedHead.timestamp)) * 1000
  t.mock.method(Date, 'now', () => instant)
  const early = `0x${(BigInt(finalizedHead.timestamp) - 181n).toString(16)}`
  const late = `0x${(BigInt(finalizedHead.timestamp) + 181n).toString(16)}`
  for (const pair of [
    [null, finalizedHead],
    [inclusionBlock, null],
    [inclusionBlock, timeout],
    [timeout, finalizedHead],
    ...[early, late, undefined, 'latest', 123, '0x01'].map((timestamp) => [
      inclusionBlock,
      { ...finalizedHead, timestamp },
    ]),
  ]) {
    const { calls, stages, task } = reader(['0x38', { txData, receipt }, ...pair])
    await assert.rejects(task)
    assert.deepEqual(calls, [...start, ...head])
    assert.deepEqual(stages, ['Reading transaction', 'Checking finality'])
  }
})

test('captured inputs replay exactly through both response shapes with no implicit side effects', async (t) => {
  t.mock.method(Date, 'now', () => Number(BigInt(finalizedHead.timestamp)) * 1000)
  const metadata = [sample.payerCode, sample.disperseCode, sample.tokenCode, sample.decimals]
  for (const fallback of [false, true]) {
    const reads = fallback ? [unavailable, txData, receipt] : [{ txData, receipt }]
    const { calls, stages, task } = reader(
      ['0x38', ...reads, inclusionBlock, finalizedHead, ...metadata],
      `0x${hash.slice(2).toUpperCase()}`,
    )
    const result = await task
    assert.deepEqual(calls, [...start, ...(fallback ? split : []), ...head, ...state])
    assert.deepEqual(stages, ['Reading transaction', 'Checking finality'])
    assert.equal(verify(result, hash, 'live').hash, hash)
    await verifySignature(result)
  }
  for (let i = 0; i < 4; i++) {
    const failed: unknown[] = [...metadata]
    failed[i] = timeout
    const { calls, task } = reader(['0x38', { txData, receipt }, inclusionBlock, finalizedHead, ...failed])
    await assert.rejects(task, /Timed out/)
    assert.deepEqual(calls, [...start, ...head, ...state.slice(0, i < 2 ? 2 : 4)])
  }
})

test('preserve canonical block time and recheck head age after slow state reads', async (t) => {
  const instant = Number(BigInt(finalizedHead.timestamp)) * 1000
  let now = instant
  t.mock.method(Date, 'now', () => now)
  const inputs = [
    '0x38',
    { txData, receipt },
    { ...inclusionBlock, timestamp: txData.blockTimestamp },
    finalizedHead,
    sample.payerCode,
    sample.disperseCode,
    sample.tokenCode,
    sample.decimals,
  ]
  const result = await reader(inputs).task
  assert.equal(result.inclusionBlock.timestamp, txData.blockTimestamp)
  assert.equal(verify(result, hash, 'live').hash, hash)
  let requests = 0
  const task = retrieve(
    hash,
    async (method) => {
      if (method === 'eth_call') now += 181_000
      return inputs[requests++]
    },
    () => {},
  )
  await assert.rejects(task, /Finalized head is stale/)
  assert.equal(requests, inputs.length)
})
