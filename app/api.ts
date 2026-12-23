import { ReviewError, verify } from '../core/index.ts'
import type { check } from '../agent/job.ts'
import type { Stage } from '../network/rpc.ts'

export type Live = Awaited<ReturnType<typeof check>>
const key = document.querySelector<HTMLMetaElement>('meta[name="agent-key"]')?.content
export const local = !!key && location.origin === 'http://127.0.0.1:43156'
export async function request(hash: string, signal: AbortSignal, stage: (name: Stage) => void) {
  if (!local || !key) throw Error('Open the local agent first.')
  const res = await fetch('/verify', {
    method: 'POST',
    redirect: 'error',
    cache: 'no-store',
    credentials: 'omit',
    body: JSON.stringify({ hash }),
    signal,
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
  })
  if (res.status === 409)
    throw new ReviewError(
      'Unconfirmed',
      'Another review is using the agent. Wait for it to finish and try again.',
    )
  if (!res.ok || !res.body)
    throw new ReviewError('Unconfirmed', 'The local agent is unavailable. Restart it and reload this page.')
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += value
    if (buffer.length > 6_000_000) throw Error('Oversized response')
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''
    for (const line of lines) {
      const event = JSON.parse(line)
      if (event.stage) {
        stage(event.stage)
        continue
      }
      if (event.status) throw new ReviewError(event.status, event.message)
      const { evidence, route } = event as Live
      if (
        route.observer.state !== 'ready' ||
        !Number.isFinite(route.completedAt) ||
        Math.abs(Date.now() - route.completedAt) > 30000
      )
        throw new ReviewError('Unconfirmed', 'The route proof has expired. Run a fresh Nym check.')
      const payment = verify(evidence, hash, 'live')
      return { payment, evidence, route }
    }
  }
  throw Error('Verification interrupted')
}
