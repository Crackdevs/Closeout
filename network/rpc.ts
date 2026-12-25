export type RPC = (method: string, params: unknown[]) => Promise<unknown>
export type Stage = 'Connecting to Nym' | 'Reading transaction' | 'Checking finality'
export type Progress = (stage: Stage) => void
export const validHash = (h: unknown): h is string => typeof h === 'string' && /^0x[\da-fA-F]{64}$/.test(h)
const disperse = '0xd152f549545093347a162dce210e7293f1452150'
const token = '0x55d398326f99059ff775485246999027b3197955'
const quantity = /^0x(?:0|[1-9a-f][a-f0-9]{0,15})$/
function object(data: unknown) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('Missing evidence')
  return data as Record<string, unknown>
}
function requireFreshHead(timestamp: unknown): asserts timestamp is string {
  if (
    typeof timestamp !== 'string' ||
    !quantity.test(timestamp) ||
    Math.abs(Date.now() - Number(BigInt(timestamp)) * 1000) > 180_000
  )
    throw Error('Finalized head is stale. Check the system clock.')
}

// Shared by the isolated job and the opt-in public-fixture recorder. No provider selection.
export async function retrieve(hash: string, rpc: RPC, progress: Progress) {
  if (!validHash(hash)) throw Error('Invalid hash')
  hash = hash.toLowerCase()
  progress('Reading transaction')
  const chainId = await rpc('eth_chainId', [])
  if (chainId !== '0x38') throw Error('Wrong network')
  let transaction: unknown, proof: unknown
  try {
    const result = object(await rpc('eth_getTransactionDataAndReceipt', [hash]))
    transaction = result.txData
    proof = result.receipt
  } catch (error) {
    if ((error as { code?: number })?.code !== -32601) throw error
    ;[transaction, proof] = await Promise.all([
      rpc('eth_getTransactionByHash', [hash]),
      rpc('eth_getTransactionReceipt', [hash]),
    ])
  }
  const txData = object(transaction),
    receipt = object(proof)
  const { blockNumber, from } = txData
  if (
    txData.hash !== hash ||
    receipt.transactionHash !== hash ||
    typeof blockNumber !== 'string' ||
    !quantity.test(blockNumber) ||
    blockNumber !== receipt.blockNumber ||
    !validHash(txData.blockHash) ||
    txData.blockHash !== receipt.blockHash ||
    typeof from !== 'string' ||
    !/^0x[a-f0-9]{40}$/i.test(from)
  )
    throw Error('Missing or inconsistent receipt')
  progress('Checking finality')
  const [block, head] = await Promise.all([
    rpc('eth_getBlockByNumber', [blockNumber, false]),
    rpc('eth_getBlockByNumber', ['finalized', false]),
  ])
  const { hash: blockHash, number, transactions, timestamp: includedAt } = object(block)
  const { hash: finalHash, number: finalNumber, timestamp } = object(head)
  requireFreshHead(timestamp)
  // Recent state works on pruned RPC nodes. This provides an identity check today,
  // not a historical storage proof. Transaction and receipt remain bound to their block.
  const [payerCode, disperseCode] = await Promise.all([
    rpc('eth_getCode', [from, 'latest']),
    rpc('eth_getCode', [disperse, 'latest']),
  ])
  const [tokenCode, decimals] = await Promise.all([
    rpc('eth_getCode', [token, 'latest']),
    rpc('eth_call', [{ to: token, data: '0x313ce567' }, 'latest']),
  ])
  // A slow metadata read must not reset the age of the finalized head.
  requireFreshHead(timestamp)
  return {
    mode: 'live' as const,
    chainId,
    txData,
    receipt,
    inclusionBlock: {
      number,
      hash: blockHash,
      transactions,
      ...(includedAt === undefined ? {} : { timestamp: includedAt }),
    },
    finalizedHead: { number: finalNumber, hash: finalHash, timestamp },
    payerCode,
    tokenCode,
    disperseCode,
    decimals,
  }
}
