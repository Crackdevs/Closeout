import { keccak256, recoverTransactionAddress, serializeTransaction, type Hex } from 'viem'
import { object, quantity, requireThat, ReviewError, wallet } from './common.ts'

function part(value: unknown): Hex {
  requireThat(
    typeof value === 'string' && /^0x[0-9a-fA-F]{1,64}$/.test(value) && BigInt(value) > 0n,
    'The signature is incomplete.',
    'Unconfirmed',
  )
  return `0x${value.slice(2).padStart(64, '0')}` as Hex
}

export function serializeSigned(tx: Record<string, unknown>) {
  const nonce = Number(quantity(tx.nonce, 'Nonce'))
  requireThat(Number.isSafeInteger(nonce), 'Nonce exceeds the supported serialization range.', 'Unsupported')
  const type = tx.type
  requireThat(
    type === '0x0' || type === '0x1' || type === '0x2',
    'Only ordinary chain-bound type 0, 1 or 2 transfers are supported.',
    'Unsupported',
  )
  requireThat(
    ((type === '0x0' && tx.accessList === undefined) ||
      (Array.isArray(tx.accessList) && tx.accessList.length === 0)) &&
      tx.authorizationList === undefined &&
      tx.blobVersionedHashes === undefined,
    'Access lists, authorizations and blob transactions are outside scope.',
    'Unsupported',
  )
  const v = quantity(tx.v, 'Signature parity')
  requireThat(
    type === '0x0' ? v === 147n || v === 148n : v === 0n || v === 1n,
    'The signature is not bound to the supported chain and transaction type.',
    'Unsupported',
  )
  if (tx.yParity !== undefined)
    requireThat(
      quantity(tx.yParity, 'Signature parity') === (type === '0x0' ? v - 147n : v),
      'Signature fields disagree.',
      'Unconfirmed',
    )
  const signature = { r: part(tx.r), s: part(tx.s), v }
  const base = {
    nonce,
    chainId: 56,
    to: wallet(tx.to, 'Destination') as Hex,
    gas: quantity(tx.gas, 'Gas'),
    data: tx.input as Hex,
    value: quantity(tx.value, 'Native value'),
  }
  try {
    const raw =
      type === '0x2'
        ? serializeTransaction(
            {
              ...base,
              type: 'eip1559',
              maxFeePerGas: quantity(tx.maxFeePerGas, 'Fee limit'),
              maxPriorityFeePerGas: quantity(tx.maxPriorityFeePerGas, 'Priority fee'),
            },
            signature,
          )
        : serializeTransaction(
            {
              ...base,
              type: type === '0x0' ? 'legacy' : 'eip2930',
              gasPrice: quantity(tx.gasPrice, 'Gas price'),
            },
            signature,
          )
    requireThat(
      typeof tx.hash === 'string' && keccak256(raw) === tx.hash.toLowerCase(),
      'The signed transaction bytes do not match the requested hash.',
      'Unconfirmed',
    )
    return raw
  } catch (e) {
    if (e instanceof ReviewError) throw e
    throw new ReviewError('Unconfirmed', 'Cannot validate the signed transaction bytes.')
  }
}

export async function verifySignature(evidence: unknown): Promise<void> {
  const tx = object(object(evidence, 'Evidence').txData, 'Transaction')
  const serializedTransaction = serializeSigned(tx)
  try {
    const recovered = await recoverTransactionAddress({ serializedTransaction })
    requireThat(
      recovered.toLowerCase() === wallet(tx.from, 'Payer'),
      'The signing address disagrees with the transaction.',
      'Unconfirmed',
    )
  } catch (e) {
    if (e instanceof ReviewError) throw e
    throw new ReviewError('Unconfirmed', 'Cannot recover the payer from the transaction signature.')
  }
}
