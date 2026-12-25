import {
  decodeFunctionData,
  encodeFunctionData,
  keccak256,
  parseAbi,
  stringToHex,
  toFunctionSelector,
  type Hex,
} from 'viem'
import {
  checkSize,
  COUNT,
  DISPERSE,
  MAX,
  object,
  quantity,
  requireThat,
  ReviewError,
  TOKEN,
  wallet,
  type Pair,
} from './common.ts'

const abi = parseAbi(['function disperseToken(address token, address[] recipients, uint256[] values)'])
export const SELECTOR = toFunctionSelector(abi[0])
type Call = {
  from: string
  nonce: string
  binding: string
  payouts: Pair[]
  total: bigint
}

function decode(data: Hex) {
  try {
    const { args } = decodeFunctionData({ abi, data })
    const canonical = encodeFunctionData({ abi, functionName: 'disperseToken', args })
    requireThat(canonical.toLowerCase() === data, 'Use canonical ABI encoding without extra bytes.')
    return args
  } catch {
    throw new ReviewError(
      'Hold for review',
      'Calldata does not decode and re-encode exactly. Check both arrays and padding.',
    )
  }
}

export function decodeCall(
  from: string,
  nonceValue: bigint,
  to: unknown,
  value: bigint,
  input: unknown,
): Call {
  requireThat(
    nonceValue <= BigInt(Number.MAX_SAFE_INTEGER),
    'Nonce is outside the supported serialization range.',
    'Unsupported',
  )
  const nonce = nonceValue.toString()
  requireThat(
    wallet(to, 'Destination') === DISPERSE && value === 0n,
    'Only a direct call to Disperse with zero native value is supported.',
    'Unsupported',
  )
  requireThat(from !== DISPERSE && from !== TOKEN, 'The payer must be an external account.', 'Unsupported')
  requireThat(
    typeof input === 'string' &&
      input.length <= 10 + 64 * (5 + 2 * COUNT) &&
      /^0x(?:[0-9a-fA-F]{2})*$/.test(input),
    'Use hex calldata for up to 500 recipients.',
  )
  const data = input.toLowerCase() as Hex
  requireThat(
    data.startsWith(SELECTOR),
    'Only disperseToken(address,address[],uint256[]) is supported.',
    'Unsupported',
  )
  // Bound offsets and lengths before passing attacker-controlled arrays to the ABI decoder.
  const word = (i: number) => BigInt(`0x${data.slice(10 + i * 64, 74 + i * 64) || '0'}`)
  const n = word(3)
  requireThat(
    n >= 1n &&
      n <= BigInt(COUNT) &&
      word(1) === 96n &&
      word(2) === (4n + n) * 32n &&
      data.length === 10 + 64 * (5 + 2 * Number(n)) &&
      word(4 + Number(n)) === n,
    'Use two equal, nonempty arrays in canonical order without extra bytes.',
  )
  const [token, recipients, amounts] = decode(data)
  requireThat(
    token.toLowerCase() === TOKEN,
    'The token contract is outside the supported scope.',
    'Unsupported',
  )
  let total = 0n
  const payouts = recipients.map((address, i) => {
    const recipient = wallet(address, `Recipient ${i + 1}`)
    requireThat(
      recipient !== DISPERSE && recipient !== TOKEN,
      'Contract self-payments are outside scope.',
      'Unsupported',
    )
    const amount = amounts[i]
    requireThat(amount !== undefined && amount > 0n, 'Each token payment must be positive.')
    total += amount
    requireThat(total <= MAX, 'The payment total overflows uint256.')
    return { recipient, amount }
  })
  const binding = keccak256(
    stringToHex(JSON.stringify(['closeout/1', '56', from, DISPERSE, nonce, '0', data])),
  )
  return { from, nonce, payouts, total, binding }
}

const fields = ['chainId', 'from', 'to', 'nonce', 'value', 'data']
const gasFields = ['gas', 'gasPrice', 'maxFeePerGas', 'maxPriorityFeePerGas']

function fieldQuantity(value: unknown, label: string): bigint {
  if (typeof value === 'number') {
    requireThat(
      Number.isSafeInteger(value) && value >= 0,
      `${label} must be a safe unsigned integer. Use a string for large values.`,
    )
    return BigInt(value)
  }
  if (typeof value === 'string' && /^(?:0|[1-9]\d{0,77})$/.test(value)) {
    requireThat(BigInt(value) <= MAX, `${label} cannot exceed uint256.`)
    return BigInt(value)
  }
  return quantity(value, label, 'Hold for review')
}

export function proposal(text: string, expectedPayer: string): Call {
  checkSize(text, 'Proposal')
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new ReviewError('Hold for review', 'Proposal must be valid unsigned JSON.')
  }
  const obj = object(parsed, 'Proposal', 'Hold for review')
  // This envelope is deliberately flat. Reject duplicate names before accepting
  // the last-write-wins result from JSON.parse. No key or value needs escapes.
  const keys = Object.keys(obj)
  const rawFields = [...text.matchAll(/"([a-zA-Z]+)"\s*:/g)]
  requireThat(
    rawFields.length === keys.length &&
      !/[\\[\]]/.test(text) &&
      !/:\s*(?:-|\d+[.Ee])/.test(text) &&
      fields.every((k) => Object.hasOwn(obj, k)) &&
      keys.every((k) => fields.includes(k) || gasFields.includes(k)),
    'Use chainId, from, to, nonce, value and data exactly once. Only integer gas fields may be added.',
  )
  for (const gas of gasFields) if (Object.hasOwn(obj, gas)) fieldQuantity(obj[gas], gas)
  requireThat(
    fieldQuantity(obj.chainId, 'Chain ID') === 56n,
    'Use BNB Smart Chain mainnet, chain ID 56.',
    'Unsupported',
  )
  const from = wallet(obj.from, 'Proposal payer')
  requireThat(
    wallet(expectedPayer, 'Expected payer') === from,
    'The payer differs from the independently supplied address.',
  )
  return decodeCall(
    from,
    fieldQuantity(obj.nonce, 'Nonce'),
    obj.to,
    fieldQuantity(obj.value, 'Value'),
    obj.data,
  )
}
