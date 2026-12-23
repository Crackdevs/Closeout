import fixture from '../fixtures/A.json' with { type: 'json' }
import type { RPC } from './rpc.ts'
const tx = fixture.txData
export const fixtureId = tx.hash
export const flowNames = ['transaction', 'receipt', 'inclusionAndFinality'] as const
export type Measurement = {
  flow: (typeof flowNames)[number]
  round: 'first' | 'repeat'
  ms: number
  outcome: string
}
export function reason(e: unknown) {
  if (e instanceof Error && (/timeout|timed out/i.test(e.message) || e.name === 'TimeoutError'))
    return 'timeout'
  if (
    e instanceof Error &&
    [
      'Nym route closed',
      'Nym setup failed',
      'Nym startup route unconfirmed',
      'Nym route unavailable',
      'Nym worker stopped',
      'Endpoint response unavailable',
      'RPC error',
      'Invalid RPC envelope',
      'evidence mismatch',
    ].includes(e.message)
  )
    return e.message
  return 'unavailable'
}
export async function measure(rpc: RPC) {
  const samples: Measurement[] = []
  const check = (condition: unknown) => {
    if (!condition) throw new Error('evidence mismatch')
  }
  for (const round of ['first', 'repeat'] as const) {
    for (const flow of flowNames) {
      const started = performance.now()
      let outcome = 'ok'
      try {
        if (flow === 'transaction') {
          const result = (await rpc('eth_getTransactionByHash', [tx.hash])) as typeof tx
          check(result.hash === tx.hash && result.blockHash === tx.blockHash && result.input === tx.input)
        } else if (flow === 'receipt') {
          const result = (await rpc('eth_getTransactionReceipt', [tx.hash])) as typeof fixture.receipt
          check(
            result.transactionHash === tx.hash &&
              result.status === '0x1' &&
              result.blockHash === tx.blockHash &&
              result.logs.length === 6,
          )
        } else {
          const block = (await rpc('eth_getBlockByNumber', [tx.blockNumber, false])) as {
            hash: string
            number: string
            transactions: string[]
          }
          const head = (await rpc('eth_getBlockByNumber', ['finalized', false])) as {
            hash: string
            number: string
            timestamp: string
          }
          check(
            block.hash === tx.blockHash &&
              block.number === tx.blockNumber &&
              block.transactions[Number(tx.transactionIndex)] === tx.hash &&
              /^0x[0-9a-f]{64}$/.test(head.hash) &&
              BigInt(head.number) >= BigInt(tx.blockNumber) &&
              Math.abs(Date.now() - 1000 * Number(head.timestamp)) <= 180000,
          )
        }
      } catch (e) {
        outcome = reason(e)
      }
      samples.push({ round, flow, ms: Math.round(performance.now() - started), outcome })
      if (outcome !== 'ok') return samples
    }
  }
  return samples
}
export function median(samples: number[]) {
  if (!samples.length) return null
  const sorted = samples.toSorted((a, b) => a - b)
  return (sorted[Math.floor((samples.length - 1) / 2)] + sorted[Math.floor(samples.length / 2)]) / 2
}
export function summarize(samples: Measurement[]) {
  return flowNames.flatMap((flow) =>
    (['first', 'repeat'] as const).map((round) => {
      const matching = samples.filter((x) => x.flow === flow && x.round === round)
      const ok = matching.filter((x) => x.outcome === 'ok')
      return {
        flow,
        round,
        success: ok.length,
        failed: matching.length - ok.length,
        timeouts: matching.filter((x) => x.outcome === 'timeout').length,
        medianMs: median(ok.map((x) => x.ms)),
      }
    }),
  )
}
