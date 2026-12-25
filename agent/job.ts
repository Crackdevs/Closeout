import { verify, verifySignature, ReviewError } from '../core/index.ts'
import { retrieve, validHash, type Stage } from '../network/rpc.ts'
import { openTunnel } from '../network/transport.ts'
import { cleanRoute, counters, observe } from '../network/observer.ts'

export async function check(hash: string, progress: (stage: Stage) => void) {
  if (!validHash(hash)) throw new Error('Invalid request')
  progress('Connecting to Nym')
  const start = performance.now()
  const tunnel = await openTunnel()
  const setupMs = Math.round(performance.now() - start)
  const calls: { method: string; ms: number; ok: boolean }[] = []
  try {
    const evidence = await retrieve(
      hash,
      async (method, params) => {
        const began = performance.now()
        let ok = false
        try {
          const result = await tunnel.rpc(method, params)
          ok = true
          return result
        } finally {
          calls.push({ method, ms: Math.round(performance.now() - began), ok })
        }
      },
      progress,
    )
    verify(evidence, hash, 'live')
    await verifySignature(evidence)
    const observer = tunnel.stats()
    if (
      observer.state !== 'ready' ||
      observer.requests !== calls.length ||
      observer.dispatches !== calls.length ||
      !cleanRoute(observer)
    )
      throw Error('Nym route unavailable')
    const route = {
      setupMs,
      calls,
      elapsedMs: Math.round(performance.now() - start),
      completedAt: Date.now(),
      observer,
    }
    return { evidence, route }
  } finally {
    await tunnel.close()
  }
}

if (process.send) {
  // Only the disposable SDK worker may open network connections.
  const guard = observe(counters(), 'isolated')
  process.once('disconnect', () => process.exit(1))
  process.once('message', async (hash) => {
    let response: unknown
    try {
      if (!validHash(hash)) throw Error()
      const result = await check(hash, (stage) => process.send?.({ stage }))
      const jobObserver = guard.snapshot()
      if (
        jobObserver.blocked ||
        jobObserver.setupSockets ||
        jobObserver.udp ||
        jobObserver.httpRequests ||
        jobObserver.undiciRequests
      )
        throw Error()
      response = { ...result, route: { ...result.route, jobObserver } }
    } catch (error) {
      response =
        error instanceof ReviewError
          ? { status: error.status, message: error.message }
          : {
              status: 'Unconfirmed',
              message: 'The Nym route or fresh BSC evidence was unavailable. No direct retry was made.',
            }
    }
    process.send?.(response, () => process.exit(0))
  })
}
