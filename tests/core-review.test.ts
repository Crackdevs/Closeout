import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { encodeFunctionData, getAddress, parseAbi } from 'viem'
import {
  compare,
  exportCSV,
  format,
  parseCSV,
  proposal,
  ReviewError,
  SELECTOR,
  verify,
} from '../core/index.ts'
import f from '../fixtures/A.json' with { type: 'json' }

const sample = (file: string) => readFileSync(`public/examples/${file}`, 'utf8')
const approved = parseCSV(sample('approved.csv'))
const archived = verify(f, f.txData.hash, 'archived')
const text = sample('proposal.json')
const envelope = JSON.parse(text)
const payer = f.txData.from
const call = (fields: Record<string, unknown> = {}) =>
  proposal(JSON.stringify({ ...envelope, ...fields }), payer)
const check = (file: string) => compare(parseCSV(sample(file)), archived.payouts).map((row) => row.outcome)

test('exact comparison survives approval reordering and alternate case', () => {
  const rows = compare(approved.toReversed(), archived.payouts)
  assert.deepEqual(
    rows.map((row) => row.logIndex),
    [220, 219, 218, 217],
  )
  assert.ok(rows.every((row) => row.outcome === 'match'))
  assert.deepEqual(check('approved.csv'), ['match', 'match', 'match', 'match'])
  const win = sample('approved.csv')
    .replaceAll('\n', '\r\n')
    .replace(approved[0].recipient, getAddress(approved[0].recipient))
  assert.deepEqual(parseCSV(win), approved)
})
test('equal-total synthetic substitution and swap flag exactly the changed lines', () => {
  for (const file of ['changed.csv', 'swapped.csv']) {
    assert.equal(
      parseCSV(sample(file)).reduce((n, p) => n + p.amount, 0n),
      380n * 10n ** 18n,
    )
  }
  assert.deepEqual(check('changed.csv'), ['match', 'wallet', 'match', 'match'])
  assert.deepEqual(check('swapped.csv'), ['amount', 'amount', 'match', 'match'])
})
test('missing, extra and repeated recipients stay distinguishable', () => {
  assert.deepEqual(
    compare(approved, archived.payouts.slice(0, 2)).map((r) => r.outcome),
    ['match', 'match', 'missing', 'missing'],
  )
  assert.deepEqual(
    compare(approved.slice(0, 2), archived.payouts).map((r) => r.outcome),
    ['match', 'match', 'unexpected', 'unexpected'],
  )
  assert.throws(() => compare(approved, [...archived.payouts, archived.payouts[0]]), /only once/)
})
test('one unit discrepancies remain exact in UI formatting and exports', () => {
  const one = parseCSV(sample('approved.csv').replace(',120', ',120.000000000000000001'))
  const rows = compare(one, archived.payouts)
  assert.equal(rows[0].outcome, 'amount')
  assert.equal(one[0].amount - approved[0].amount, 1n)
  assert.equal(format(one[0].amount), '120.000000000000000001')
  assert.match(exportCSV(rows), /120\.000000000000000001/)
  assert.equal(format(-1n), '-0.000000000000000001')
})
test('spreadsheet formula defenses cover attacker-supplied labels', () => {
  for (const raw of ['=A1', '+7', '-90', '@A', '\t=1', '\r=1', ' -=2']) {
    const out = exportCSV([{ reference: raw, outcome: 'missing' }])
    assert.ok(out.includes(`"'${raw}"`))
  }
})
const header = 'reference,recipient,amount\n'
const line = (ref = 'X', to = approved[0].recipient, amt = '1') => [ref, to, amt].join(',')
const max = (1n << 256n) - 1n
test('raw approval text rejects invisible whitespace even outside quoted fields', () => {
  const plain = sample('approved.csv').replace('P002,', '"P002",')
  assert.deepEqual(parseCSV(plain), approved)
  for (const hidden of [' ', '\t', '\v', '\u00a0', '\ufeff', '\u2028']) {
    const raw = plain.replace('"P002",', `"P002"${hidden},`)
    assert.throws(() => parseCSV(raw), /Row 3/)
  }
})
test('no ambiguous or unsafe approvals accepted', () => {
  const bad = [
    '',
    header,
    `${header + line()}\n\n`,
    `${header}x,y\n`,
    `${header + line()}\n,`,
    `${header + line()}\n${line('Y')}`,
    `${header + line()}\n${line('x', approved[1].recipient)}`,
    `${header}X,"abc,1`,
    `${header + line()}\n${line('Y', approved[1].recipient, '-1')}`,
    `${header + line('X', undefined, format(max))}\n${line('Y', approved[1].recipient)}`,
    ...[
      '',
      '-1',
      '1e0',
      '0',
      '00',
      '0.0000000000000000001',
      '+2',
      '.5',
      '0.',
      '2_000',
      '1\u200b',
      ' 3',
      '3 ',
      format(max + 1n),
    ].map((a) => header + line('X', undefined, a)),
    ...['', `0x${'0'.repeat(40)}`, '0xEEE', '0xZZ', '0xCa514fd85e377135f0c44a48d754512267b1de63'].map(
      (a) => header + line('X', a),
    ),
    ...['', '\t', '@y', '=x', '-a', '\u200B', 'x\u202e', 'x'.repeat(65)].map((a) => header + line(a)),
    `\uFEFF${header}${line()}`,
    header + line().repeat(5000),
    header + `${line()}\n`.repeat(501),
  ]
  for (const raw of bad) assert.throws(() => parseCSV(raw), ReviewError)
  assert.equal(parseCSV(header + line('X', undefined, format(max)))[0].amount, max)
  assert.throws(() => parseCSV(sample('invalid.csv')), /Row 4/)
})

test('before signing, only fee and gas changes leave the binding unchanged', () => {
  assert.equal(SELECTOR, '0xc73a2d60')
  const proposed = call({ gasPrice: '100', gas: '21000', chainId: 56, nonce: 974, value: 0 })
  assert.equal(proposed.binding, archived.binding)
  assert.equal(proposed.total, 380n * 10n ** 18n)
  assert.ok(compare(approved, proposed.payouts).every((r) => r.outcome === 'match'))
  assert.notEqual(call({ nonce: '975' }).binding, archived.binding)
  assert.throws(() => call({ nonce: '9007199254740992' }), ReviewError)
  assert.notEqual(
    proposal(text.replace(payer, approved[0].recipient), approved[0].recipient).binding,
    archived.binding,
  )
  assert.throws(() => proposal(text, approved[0].recipient), /payer/)
  assert.throws(() => proposal(text, ''), /payer/)
})
test('calldata array ordering binds the proposal independently of approval order', () => {
  const rev = approved.toReversed()
  const abi = parseAbi(['function disperseToken(address,address[],uint256[])'])
  const wallets = rev.map((item) => getAddress(item.recipient))
  const amounts = rev.map((item) => item.amount)
  const data = encodeFunctionData({
    abi,
    args: [f.receipt.logs[0].address as `0x${string}`, wallets, amounts],
  })
  const proposed = call({ data })
  assert.notEqual(proposed.binding, archived.binding)
  assert.ok(compare(approved, proposed.payouts).every((r) => r.outcome === 'match'))
  assert.throws(
    () =>
      call({
        data: encodeFunctionData({
          abi,
          args: [f.receipt.logs[0].address as `0x${string}`, wallets, amounts.slice(1)],
        }),
      }),
    ReviewError,
  )
})
test('an invalid local proposal is a hold, never an unavailable network result', () => {
  for (const input of [
    'null',
    '[]',
    text.replace('"0x3ce"', '"0x00"'),
    JSON.stringify({ ...envelope, gas: '2e4' }),
  ]) {
    assert.throws(() => proposal(input, payer), { status: 'Hold for review' })
  }
})
test('reject malformed or ambiguous unsigned envelopes and noncanonical ABI', () => {
  const data = f.txData.input
  for (const fields of [
    { value: '1' },
    { value: '-0' },
    { nonce: 9007199254740992 },
    { nonce: '0x00' },
    { chainId: '0x1' },
    { to: payer },
    { from: undefined },
    { r: '0x1' },
    { accessList: [] },
    { data: `${data}00` },
    { data: '0xdeadbeef' },
    { data: data.replace('55d398', '44d398') },
    { data: data.slice(0, 202) + 'f'.repeat(64) + data.slice(266) },
    { data: `${data.slice(0, 10)}f${data.slice(11)}` },
    { data: '0x123' },
    { data: data.slice(0, -64) + '0'.repeat(64) },
  ])
    assert.throws(() => call(fields), ReviewError)
  for (const input of [
    '',
    '[]',
    '{}',
    text.replace('{', '{"nonce":1,'),
    text.replace('"0x3ce"', '9.74e2'),
    text.replace('"0x3ce"', '974.0000000000000000001'),
    text.replace('nonce', 'n\\u006fnce'),
    ' '.repeat(131073),
  ]) {
    assert.throws(() => proposal(input, payer), ReviewError)
  }
})
