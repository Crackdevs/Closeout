import { getAddress } from 'viem'

export const DISPERSE = '0xd152f549545093347a162dce210e7293f1452150'
export const TOKEN = '0x55d398326f99059ff775485246999027b3197955'
export const MAX = (1n << 256n) - 1n
export const COUNT = 500
export const LIMIT = 128 * 1024

type Failure = 'Hold for review' | 'Unconfirmed' | 'Unsupported'
export class ReviewError extends Error {
  status: Failure
  constructor(status: Failure, message: string) {
    super(message)
    this.name = 'ReviewError'
    this.status = status
  }
}
export function requireThat(ok: unknown, reason: string, status: Failure = 'Hold for review'): asserts ok {
  if (!ok) throw new ReviewError(status, reason)
}
export function wallet(value: unknown, label: string): string {
  const fix = `${label} must be a nonzero 0x address with 40 hex digits. Check mixed-case spelling.`
  requireThat(typeof value === 'string' && /^0x[a-fA-F0-9]{40}$/.test(value) && !/^0x0+$/.test(value), fix)
  const body = value.slice(2)
  if (/[a-f]/.test(body) && /[A-F]/.test(body)) requireThat(getAddress(value) === value, fix)
  return value.toLowerCase()
}
export type Pair = { recipient: string; amount: bigint }
export type Payout = Pair & { logIndex: number }
export type Approved = Pair & { reference: string }
export type Row = {
  reference: string
  expected?: string
  actual?: string
  expectedAmount?: bigint
  actualAmount?: bigint
  logIndex?: number
  outcome: 'match' | 'wallet' | 'amount' | 'missing' | 'unexpected'
}
export function object(
  input: unknown,
  name: string,
  status: Failure = 'Unconfirmed',
): Record<string, unknown> {
  requireThat(
    input !== null && typeof input === 'object' && !Array.isArray(input),
    `${name} is missing or malformed.`,
    status,
  )
  return input as Record<string, unknown>
}
export function quantity(value: unknown, label: string, status: Failure = 'Unconfirmed'): bigint {
  requireThat(
    typeof value === 'string' && /^0x(?:0|[1-9a-f][0-9a-f]{0,63})$/i.test(value),
    `${label} must be a canonical hex quantity.`,
    status,
  )
  return BigInt(value)
}
export function checkSize(text: string, kind: string) {
  requireThat(
    typeof text === 'string' && text.length <= LIMIT && new TextEncoder().encode(text).length <= LIMIT,
    `${kind} must be at most 128 KiB.`,
  )
}
