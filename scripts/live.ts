import { mkdir, writeFile, appendFile } from 'node:fs/promises'
import { fixtures } from '../network/public.ts'
import { cleanRoute } from '../network/observer.ts'
import { openTunnel } from '../network/transport.ts'
import { retrieve } from '../network/rpc.ts'

const ids = process.argv.slice(2)
if (!ids.length) ids.push('A')
if (ids.some((id) => !Object.hasOwn(fixtures, id))) throw Error('Use public identifiers A, B, C or D only.')
await mkdir('reports', { recursive: true })
for (const id of ids) {
  const when = new Date().toISOString()
  const start = performance.now()
  const calls: { method: string; ms: number; ok: boolean }[] = []
  let tunnel: Awaited<ReturnType<typeof openTunnel>> | undefined,
    stats: unknown,
    verified = false,
    reason = 'connection'
  console.log(id, 'Connecting to Nym')
  try {
    tunnel = await openTunnel()
    const route = tunnel
    reason = 'retrieval'
    const evidence = await retrieve(
      fixtures[id],
      async (method, params) => {
        const t = performance.now()
        let ok = false
        try {
          const result = await route.rpc(method, params)
          ok = true
          return result
        } finally {
          calls.push({ method, ms: Math.round(performance.now() - t), ok })
          console.log(id, method, ok ? 'received' : 'failed')
        }
      },
      (stage) => console.log(id, stage),
    )
    reason = 'verification'
    const { verify, verifySignature, format } = await import('../core/index.ts')
    const payment = verify(evidence, fixtures[id], 'live')
    await verifySignature(evidence)
    const observed = route.stats()
    if (!cleanRoute(observed) || observed.requests !== calls.length || observed.dispatches !== calls.length)
      throw Error('Unexpected network activity')
    reason = 'disconnect'
    await route.close()
    stats = route.stats()
    tunnel = undefined
    reason = 'save'
    await writeFile('fixtures/' + id + '.nym.json', JSON.stringify(evidence, null, 2) + '\n')
    console.log(
      id,
      payment.payouts.length,
      'payouts,',
      format(payment.total),
      'tokens, block',
      payment.blockNumber,
    )
    verified = true
    reason = 'verified'
  } catch (e) {
    if (e instanceof Error) console.log(id, reason, e.message)
    stats = (e as { stats?: unknown })?.stats
    process.exitCode = 1
  } finally {
    if (tunnel) {
      try {
        await tunnel.close()
      } catch {
        reason = 'disconnect'
        process.exitCode = 1
      } finally {
        stats = tunnel.stats()
      }
    }
    await appendFile(
      'reports/retrieval.ndjson',
      JSON.stringify({
        when,
        id,
        verified,
        reason,
        calls,
        stats,
        ms: Math.round(performance.now() - start),
      }) + '\n',
    )
  }
}
