import { bytesToHex, keccak256, stringToHex, type Hex } from 'viem'
import { decodeCall } from './call.ts'
import { COUNT, DISPERSE, object, quantity, requireThat, TOKEN, wallet, type Payout } from './common.ts'
import { DISPERSE_CODE_HASH, TOKEN_CODE_HASH } from './pins.ts'
import { serializeSigned } from './signed.ts'

const TRANSFER = keccak256(stringToHex('Transfer(address,address,uint256)'))
const APPROVAL = keccak256(stringToHex('Approval(address,address,uint256)'))
const digest = /^0x[0-9a-fA-F]{64}$/

export type Payment = {
  hash: string
  from: string
  nonce: string
  blockNumber: string
  blockHash: string
  finalizedNumber: string
  funded: bigint
  total: bigint
  payouts: Payout[]
  fundingIndex: number
  approvalIndexes: number[]
  binding: string
}

function hash32(value: unknown): string {
  requireThat(
    typeof value === 'string' && digest.test(value) && BigInt(value) !== 0n,
    'Missing or invalid transaction or block hash.',
    'Unconfirmed',
  )
  return value.toLowerCase()
}

function runtime(value: unknown, pin: string, contract: string) {
  requireThat(
    typeof value === 'string' && value.length <= 131074 && /^0x(?:[0-9a-fA-F]{2})+$/.test(value),
    `Missing or malformed ${contract} bytecode.`,
    'Unconfirmed',
  )
  requireThat(
    keccak256(value as Hex) === pin,
    `${contract} runtime differs from the verified code.`,
    'Unsupported',
  )
}

function topic(value: unknown) {
  requireThat(
    typeof value === 'string' && /^0x0{24}[0-9a-fA-F]{40}$/.test(value),
    'A transfer topic has invalid ABI padding.',
    'Unconfirmed',
  )
  return wallet(`0x${value.slice(-40)}`, 'Event address')
}

// A receipt commits to a 2048-bit bloom of its emitters and indexed topics.
// This checks internal consistency only. It cannot authenticate an RPC response.
function checkBloom(value: unknown, fields: Set<Hex>) {
  const bits = new Uint8Array(256)
  for (const field of fields) {
    const hash = keccak256(field, 'bytes')
    for (let offset = 0; offset < 6; offset += 2) {
      const index = ((hash[offset] << 8) | hash[offset + 1]) & 2047
      bits[255 - (index >> 3)] |= 1 << (index & 7)
    }
  }
  requireThat(
    typeof value === 'string' &&
      /^0x[0-9a-fA-F]{512}$/.test(value) &&
      bytesToHex(bits) === value.toLowerCase(),
    'The receipt log bloom is missing or conflicts with its events.',
    'Unconfirmed',
  )
}

function checkChain(
  e: Record<string, unknown>,
  mode: 'archived' | 'live',
  hash: string,
  height: bigint,
  blockHash: string,
  index: bigint,
) {
  const archived = mode === 'archived'
  const block = object(archived ? e.inclusionBlockSummary : e.inclusionBlock, 'Inclusion block')
  const head = object(archived ? e.finalizedHeadAtCapture : e.finalizedHead, 'Finalized head')
  const finalized = quantity(head.number, 'Finalized height')
  requireThat(
    quantity(block.number, 'Inclusion height') === height && hash32(block.hash) === blockHash,
    'The canonical block and transaction disagree.',
    'Unconfirmed',
  )
  const finalHash = hash32(head.hash)
  requireThat(
    finalized >= height && (finalized === height) === (finalHash === blockHash),
    'Finality is pending or conflicts with the inclusion block.',
    'Unconfirmed',
  )
  if (archived) {
    requireThat(block.includesPayment === true, 'Archived inclusion is missing.', 'Unconfirmed')
  } else {
    const ids = Array.isArray(block.transactions) ? block.transactions.map(hash32) : []
    requireThat(
      index < BigInt(ids.length) && ids[Number(index)] === hash && new Set(ids).size === ids.length,
      'The transaction is missing at its stated position or the block contains duplicate hashes.',
      'Unconfirmed',
    )
    requireThat(typeof e.payerCode === 'string', 'Payer code is unavailable.', 'Unconfirmed')
    requireThat(e.payerCode === '0x', 'Contract or delegated payers are outside scope.', 'Unsupported')
    runtime(e.tokenCode, TOKEN_CODE_HASH, 'Token')
    runtime(e.disperseCode, DISPERSE_CODE_HASH, 'Disperse')
    requireThat(
      typeof e.decimals === 'string' && digest.test(e.decimals),
      'Cannot confirm token precision.',
      'Unconfirmed',
    )
    requireThat(BigInt(e.decimals) === 18n, 'Unexpected token precision.', 'Unsupported')
  }
  return { finalized, block, head }
}

export function verify(evidence: unknown, requestedHash: string, mode: 'archived' | 'live'): Payment {
  const e = object(evidence, 'Evidence')
  requireThat(
    (mode === 'archived' || mode === 'live') && e.mode === mode,
    'Recorded and live evidence cannot be interchanged.',
    'Unconfirmed',
  )
  const t = object(e.txData, 'Transaction')
  const r = object(e.receipt, 'Receipt')
  requireThat(
    e.chainId === '0x38' && t.chainId === '0x38',
    'Only BNB Smart Chain mainnet is supported.',
    'Unsupported',
  )
  const hash = hash32(requestedHash)
  requireThat(
    hash32(t.hash) === hash && hash32(r.transactionHash) === hash,
    'The requested hash differs from the returned evidence.',
    'Unconfirmed',
  )
  const from = wallet(t.from, 'Payer')
  requireThat(
    t.to !== null && r.contractAddress === null,
    'Contract creation or incomplete destination evidence is outside scope.',
    'Unsupported',
  )
  requireThat(
    wallet(r.from, 'Receipt payer') === from &&
      wallet(r.to, 'Receipt destination') === wallet(t.to, 'Transaction destination') &&
      t.type === r.type,
    'Receipt and transaction fields disagree.',
    'Unconfirmed',
  )
  const height = quantity(t.blockNumber, 'Payment block')
  const blockHash = hash32(t.blockHash)
  const index = quantity(t.transactionIndex, 'Transaction index')
  function sameBlock(item: Record<string, unknown>) {
    requireThat(
      hash32(item.blockHash) === blockHash &&
        quantity(item.blockNumber, 'Block number') === height &&
        quantity(item.transactionIndex, 'Transaction index') === index,
      'Evidence refers to conflicting blocks or transaction indexes.',
      'Unconfirmed',
    )
  }
  sameBlock(r)
  const gasUsed = quantity(r.gasUsed, 'Gas used')
  const gasPrice = quantity(t.gasPrice, 'Mined gas price')
  const cumulative = quantity(r.cumulativeGasUsed, 'Cumulative gas')
  requireThat(
    gasUsed > 0n &&
      gasUsed <= quantity(t.gas, 'Gas limit') &&
      (index === 0n ? cumulative === gasUsed : cumulative >= gasUsed) &&
      quantity(r.effectiveGasPrice, 'Effective gas price') === gasPrice &&
      (t.type !== '0x2' ||
        (gasPrice >= quantity(t.maxPriorityFeePerGas, 'Priority fee') &&
          gasPrice <= quantity(t.maxFeePerGas, 'Fee limit'))),
    'Receipt gas data conflicts with the transaction or block.',
    'Unconfirmed',
  )
  const { finalized, block, head } = checkChain(e, mode, hash, height, blockHash, index)
  // Older RPC responses can omit these optional timestamps. All supplied
  // inclusion timestamps must agree, even if only the individual logs carry one.
  let blockTime: bigint | undefined
  function checkTime(value: unknown) {
    if (value === undefined) return
    const time = quantity(value, 'Payment timestamp')
    blockTime ??= time
    requireThat(time === blockTime, 'Payment block timestamps disagree.', 'Unconfirmed')
  }
  checkTime(block.timestamp)
  checkTime(t.blockTimestamp)
  checkTime(r.blockTimestamp)
  const {
    nonce,
    binding,
    total: callTotal,
    payouts: requested,
  } = decodeCall(from, quantity(t.nonce, 'Nonce'), t.to, quantity(t.value, 'Native value'), t.input)
  serializeSigned(t)
  requireThat(r.status !== '0x0', 'The transaction reverted on chain.')
  requireThat(r.status === '0x1', 'Receipt status is unavailable.', 'Unconfirmed')
  const indexes = new Set<number>()
  const bloomFields = new Set<Hex>([TOKEN])
  const payouts: Payout[] = []
  const approvalIndexes: number[] = []
  let funded = 0n
  let total = 0n
  let fundingIndex: number | undefined
  requireThat(
    Array.isArray(r.logs) && r.logs.length <= COUNT + 2,
    'Receipt logs are missing or exceed the supported limit.',
    'Unconfirmed',
  )
  for (const entry of r.logs) {
    const log = object(entry, 'Log')
    sameBlock(log)
    checkTime(log.blockTimestamp)
    requireThat(
      log.removed === false && hash32(log.transactionHash) === hash,
      'An event was removed or belongs to a different transaction.',
      'Unconfirmed',
    )
    requireThat(
      wallet(log.address, 'Emitter') === TOKEN,
      'The receipt contains events from another contract.',
      'Unsupported',
    )
    const logIndex = Number(quantity(log.logIndex, 'Log index'))
    requireThat(
      Number.isSafeInteger(logIndex) && !indexes.has(logIndex),
      'An event index is invalid or duplicated.',
      'Unconfirmed',
    )
    indexes.add(logIndex)
    const { topics, data } = log
    requireThat(
      Array.isArray(topics) && topics.length === 3 && typeof data === 'string' && digest.test(data),
      'An event has malformed topics or data.',
      'Unconfirmed',
    )
    const sig = hash32(topics[0])
    const source = topic(topics[1])
    const dest = topic(topics[2])
    for (const word of topics) bloomFields.add(word as Hex)
    if (sig === APPROVAL) {
      requireThat(
        source === from && dest === DISPERSE && approvalIndexes.length === 0,
        'Unexpected allowance event.',
      )
      approvalIndexes.push(logIndex)
      continue
    }
    requireThat(sig === TRANSFER, 'An unknown event was emitted.', 'Unsupported')
    const amount = BigInt(data)
    requireThat(amount > 0n, 'An unexplained zero transfer was emitted.')
    if (source === from && dest === DISPERSE) {
      requireThat(fundingIndex === undefined, 'Multiple funding transfers were emitted.')
      fundingIndex = logIndex
      funded = amount
    } else {
      requireThat(source === DISPERSE && dest !== DISPERSE, 'Unexpected transfer direction.')
      payouts.push({ recipient: dest, amount, logIndex })
      total += amount
    }
  }
  if (head.timestamp !== undefined && blockTime !== undefined) {
    const time = quantity(head.timestamp, 'Finalized timestamp')
    requireThat(
      finalized === height ? time === blockTime : time >= blockTime,
      'The finalized timestamp conflicts with the payment block.',
      'Unconfirmed',
    )
  }
  checkBloom(r.logsBloom, bloomFields)
  requireThat(
    fundingIndex !== undefined && funded === callTotal && total === funded,
    'Funding, outgoing transfers and the encoded total do not balance.',
  )
  const first = fundingIndex
  payouts.sort((a, b) => a.logIndex - b.logIndex)
  // Pinned transferFrom emits a Transfer and then updates the allowance.
  // Disperse follows with one transfer per element, in ABI order.
  requireThat(
    approvalIndexes.length === 1 && approvalIndexes[0] === first + 1,
    'The expected allowance update is missing or out of order.',
  )
  requireThat(
    payouts.length === requested.length &&
      payouts.every(
        (p, i) =>
          p.logIndex === first + 2 + i &&
          p.recipient === requested[i].recipient &&
          p.amount === requested[i].amount,
      ),
    'The receipt transfers do not match the encoded recipients and amounts.',
  )
  return {
    hash,
    from,
    nonce,
    blockNumber: height.toString(),
    blockHash,
    finalizedNumber: finalized.toString(),
    funded,
    total,
    payouts,
    fundingIndex,
    approvalIndexes,
    binding,
  }
}
