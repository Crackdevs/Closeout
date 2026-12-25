import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { compare, format, ReviewError, verify, verifySignature } from '../core/index.ts'
import { fixtures } from '../network/public.ts'
import a from '../fixtures/A.json' with { type: 'json' }

const hash = a.txData.hash
const other = `0x${'ba'.repeat(32)}`
const payment = verify(a, hash, 'archived')
const loadCode = (name: string) => readFileSync(`tests/data/${name}.hex`, 'utf8').trim()

for (const [id, count, distinct, expected] of [
  ['A', 4, 4, '380'],
  ['B', 3, 3, '212.013888888888888889'],
  ['C', 9, 3, '1008.037491255000010451'],
  ['D', 2, 2, '461.574883449883449884'],
] as const) {
  test(`offline replay of public Nym capture ${id}`, async () => {
    const raw = JSON.parse(readFileSync(`fixtures/${id}.nym.json`, 'utf8'))
    const p = verify(raw, fixtures[id], 'live')
    await verifySignature(raw)
    assert.equal(p.payouts.length, count)
    assert.equal(new Set(p.payouts.map((row) => row.recipient)).size, distinct)
    assert.equal(format(p.total), expected)
    assert.equal(p.funded, p.total)
    assert.equal(raw.tokenCode, loadCode('token'))
    assert.equal(raw.disperseCode, loadCode('disperse'))
    if (id === 'A') assert.deepEqual({ ...p, finalizedNumber: payment.finalizedNumber }, payment)
    if (id === 'C') assert.throws(() => compare([], p.payouts), /only once/)
  })
}

// The synthetic index array exercises the live shape only. Never export as evidence.
function synthetic() {
  const transactions = Array.from(
    { length: Number(BigInt(a.txData.transactionIndex)) },
    (_, i) => `0x${(i + 1).toString(16).padStart(64, '0')}`,
  )
  transactions.push(hash)
  return {
    ...structuredClone(a),
    mode: 'live',
    payerCode: '0x',
    tokenCode: loadCode('token'),
    disperseCode: loadCode('disperse'),
    decimals: `0x${'0'.repeat(62)}12`,
    inclusionBlock: { hash: a.txData.blockHash, number: a.txData.blockNumber, transactions },
    finalizedHead: { ...a.finalizedHeadAtCapture },
  }
}

test('A signed bytes and payer agree with the receipt, selector and block summaries', async () => {
  await verifySignature(a)
  assert.equal(payment.from, a.txData.from)
  assert.equal(payment.funded, 380n * 10n ** 18n)
  assert.equal(payment.total, payment.funded)
  assert.equal(payment.fundingIndex, 215)
  assert.deepEqual(payment.approvalIndexes, [216])
  assert.deepEqual(
    payment.payouts.map((p) => p.logIndex),
    [217, 218, 219, 220],
  )
  assert.deepEqual(
    payment.payouts.map((p) => p.amount / 10n ** 18n),
    [120n, 50n, 190n, 20n],
  )
  const reversed = structuredClone(a)
  reversed.receipt.logs.reverse()
  assert.deepEqual(verify(reversed, hash, 'archived'), payment)
  const fake = structuredClone(a)
  fake.txData.from = payment.payouts[0].recipient
  await assert.rejects(verifySignature(fake), /signing address/)
})

test('recorded summaries cannot enter the live path or override finality', () => {
  assert.throws(() => verify(a, hash, 'live'), ReviewError)
  assert.throws(() => verify({ ...a, mode: 'live' }, hash, 'live'), ReviewError)
  assert.throws(() => verify(a, other, 'archived'), ReviewError)
  assert.throws(() => verify({ ...a, receipt: null }, hash, 'archived'), ReviewError)
  assert.throws(() => verify({ ...a, txData: null }, hash, 'archived'), ReviewError)
  assert.throws(() => verify({ ...a, finalizedHeadAtCapture: null }, hash, 'archived'), ReviewError)
  assert.throws(
    () =>
      verify(
        { ...a, inclusionBlockSummary: { ...a.inclusionBlockSummary, includesPayment: false } },
        hash,
        'archived',
      ),
    ReviewError,
  )
})

test('synthetic canonical full block and independently pinned runtime bytes', () => {
  const e = synthetic()
  assert.deepEqual(verify(e, hash, 'live'), payment)
  e.finalizedHead = { hash: e.inclusionBlock.hash, number: e.inclusionBlock.number }
  assert.equal(verify(e, hash, 'live').finalizedNumber, payment.blockNumber)
})

type Mutate = (e: ReturnType<typeof synthetic>) => void
test('receipt bloom matches only the logged token and indexed topics', () => {
  const e = synthetic()
  const original = e.receipt.logsBloom
  for (const bloom of [undefined, '0x0', '0x' + '0'.repeat(512), original.slice(0, -1) + '1']) {
    const receipt = { ...e.receipt, logsBloom: bloom }
    assert.throws(() => verify({ ...e, receipt }, hash, 'live'), {
      status: 'Unconfirmed',
      message: /bloom/,
    })
  }
})

test('all supplied payment timestamps agree and finality cannot predate inclusion', () => {
  const e = synthetic()
  const time = e.txData.blockTimestamp
  const block = { ...e.inclusionBlock, timestamp: time }
  // Sub-second blocks may share a seconds timestamp.
  const head = { ...e.finalizedHead, timestamp: time }
  const valid = { ...e, inclusionBlock: block, finalizedHead: head }
  assert.deepEqual(verify(valid, hash, 'live'), payment)
  for (const input of [
    { ...valid, inclusionBlock: { ...block, timestamp: '0x1' } },
    { ...valid, receipt: { ...e.receipt, blockTimestamp: '0x1' } },
    { ...valid, finalizedHead: { ...head, timestamp: '0x1' } },
    { ...valid, finalizedHead: { ...block, timestamp: '0x7fffffff' } },
  ])
    assert.throws(() => verify(input, hash, 'live'), { status: 'Unconfirmed', message: /timestamp/ })
  e.receipt.logs[2].blockTimestamp = '0x1'
  assert.throws(() => verify(e, hash, 'live'), { status: 'Unconfirmed', message: /timestamp/ })
})

test('matching reported gas prices must still respect the signed type 2 limits', () => {
  const e = synthetic()
  for (const price of ['0x1', '0x3b9aca00']) {
    e.txData.gasPrice = price
    e.receipt.effectiveGasPrice = price
    assert.throws(() => verify(e, hash, 'live'), { status: 'Unconfirmed', message: /gas data/ })
  }
})

test('unrelated duplicate hashes also invalidate an inclusion block', () => {
  const e = synthetic()
  e.inclusionBlock.transactions[1] = e.inclusionBlock.transactions[0]
  assert.throws(() => verify(e, hash, 'live'), { status: 'Unconfirmed', message: /duplicate hashes/ })
})

const cases: Record<string, Mutate> = {
  'wrong RPC chain': (e) => {
    e.chainId = '0x1'
  },
  'wrong transaction chain': (e) => {
    e.txData.chainId = '0x1'
  },
  'wrong token with identical symbol': (e) => {
    e.receipt.logs[2].address = e.txData.from
  },
  'unexpected runtime': (e) => {
    e.tokenCode = '0x6000'
  },
  'missing code': (e) => {
    e.disperseCode = '0x'
  },
  'wrong decimals': (e) => {
    e.decimals = other
  },
  'unproven decimals': (e) => {
    e.decimals = '0x12'
  },
  'delegated payer': (e) => {
    e.payerCode = '0xef0100'
  },
  'wrong nonce invalidates signed bytes': (e) => {
    e.txData.nonce = '0x3cf'
  },
  'tampered signature': (e) => {
    e.txData.r = other
  },
  'wrong signature parity': (e) => {
    e.txData.v = '0x0'
  },
  'wrong native amount': (e) => {
    e.txData.value = '0x1'
  },
  'extra calldata bytes': (e) => {
    e.txData.input += '00'
  },
  'unsupported selector': (e) => {
    e.txData.input = e.txData.input.replace('c73a2d60', '51ba162c')
  },
  'unsupported transaction type': (e) => {
    e.txData.type = e.receipt.type = '0x4'
  },
  'wrong receipt sender': (e) => {
    e.receipt.from = e.receipt.to
  },
  'wrong recipient': (e) => {
    e.receipt.to = e.receipt.from
  },
  revert: (e) => {
    e.receipt.status = '0x0'
  },
  'noncanonical status': (e) => {
    e.receipt.status = '0x01'
  },
  'wrong receipt hash': (e) => {
    e.receipt.transactionHash = other
  },
  'excess gas': (e) => {
    e.receipt.gasUsed = '0x20000'
  },
  'wrong effective gas price': (e) => {
    e.receipt.effectiveGasPrice = '0x1'
  },
  'wrong receipt index': (e) => {
    e.receipt.transactionIndex = '0x1'
  },
  'wrong receipt height': (e) => {
    e.receipt.blockNumber = '0x1'
  },
  'wrong receipt block hash': (e) => {
    e.receipt.blockHash = other
  },
  'pending finality': (e) => {
    e.finalizedHead.number = '0x1'
  },
  'different finalized block at same height': (e) => {
    e.finalizedHead.number = e.txData.blockNumber
  },
  'conflicting canonical block': (e) => {
    e.inclusionBlock.hash = other
  },
  'missing inclusion': (e) => {
    e.inclusionBlock.transactions.pop()
  },
  'wrong index': (e) => {
    e.inclusionBlock.transactions.reverse()
  },
  'duplicate inclusion': (e) => {
    e.inclusionBlock.transactions.push(hash)
  },
  'removed log': (e) => {
    e.receipt.logs[0].removed = true
  },
  'missing payout': (e) => {
    e.receipt.logs.pop()
  },
  'missing approval': (e) => {
    e.receipt.logs.splice(1, 1)
  },
  'wrong approval destination': (e) => {
    e.receipt.logs[1].topics[2] = e.receipt.logs[2].topics[2]
  },
  'duplicate approval': (e) => {
    e.receipt.logs.push({ ...e.receipt.logs[1], logIndex: '0xdd' })
  },
  'misordered approval': (e) => {
    e.receipt.logs[1].logIndex = '0xd9'
    e.receipt.logs[2].logIndex = '0xd8'
  },
  'missing funding': (e) => {
    e.receipt.logs.shift()
  },
  'duplicate funding': (e) => {
    e.receipt.logs.push({ ...e.receipt.logs[0], logIndex: '0xdd' })
  },
  'nonconsecutive indexes': (e) => {
    e.receipt.logs[5].logIndex = '0xde'
  },
  'duplicate index': (e) => {
    e.receipt.logs[2].logIndex = e.receipt.logs[3].logIndex
  },
  'swapped payout indexes': (e) => {
    e.receipt.logs[3].logIndex = '0xd9'
    e.receipt.logs[2].logIndex = '0xda'
  },
  'conflicting log block': (e) => {
    e.receipt.logs[2].blockHash = other
  },
  'wrong log transaction': (e) => {
    e.receipt.logs[1].transactionHash = other
  },
  'malformed topics': (e) => {
    e.receipt.logs[3].topics.pop()
  },
  'spoofed transfer topic': (e) => {
    e.receipt.logs[2].topics[0] = other
  },
  'nonzero padding': (e) => {
    e.receipt.logs[4].topics[1] = other
  },
  'malformed data word': (e) => {
    e.receipt.logs[1].data = '0x0'
  },
  'unexpected direction': (e) => {
    e.receipt.logs[3].topics[1] = e.receipt.logs[0].topics[1]
  },
  'one base unit deficit': (e) => {
    e.receipt.logs[3].data = `0x${(BigInt(e.receipt.logs[3].data) - 1n).toString(16).padStart(64, '0')}`
  },
  'equal-total substitution in public events': (e) => {
    e.receipt.logs[3].topics[2] = e.receipt.logs[2].topics[2]
  },
  'equal-total swapped amounts': (e) => {
    const logs = e.receipt.logs
    ;[logs[3].data, logs[2].data] = [logs[2].data, logs[3].data]
  },
}
for (const [name, mutate] of Object.entries(cases)) {
  test(`reject ${name}`, () => {
    const e = synthetic()
    mutate(e)
    assert.throws(
      () => verify(e, hash, 'live'),
      (error: unknown) => {
        assert.ok(error instanceof ReviewError)
        assert.doesNotMatch(error.message, /0x[a-fA-F0-9]{40}/)
        if (name === 'revert') assert.equal(error.status, 'Hold for review')
        if (name === 'pending finality') assert.equal(error.status, 'Unconfirmed')
        if (name === 'unsupported selector') assert.equal(error.status, 'Unsupported')
        return true
      },
    )
  })
}
