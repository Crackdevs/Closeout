import { ReviewError, verify } from '../core/index.ts'
import { quantity } from '../core/common.ts'
import type { check } from '../agent/job.ts'
import type { Stage } from '../network/rpc.ts'

export type Live = Awaited<ReturnType<typeof check>>
const key = document.querySelector<HTMLMetaElement>('meta[name="agent-key"]')?.content
export const local = !!key && location.origin === 'http://127.0.0.1:43156'

import { completeRoute } from './route.ts'

// A stage or error message is never a payment verdict. Require a complete
// stream with one terminal result before passing the evidence to the reviewer.
async function readResult(body: NonNullable<Response['body']>, stage: (name: Stage) => void) {
  const reader = body.pipeThrough(new TextDecoderStream('utf-8', { fatal: true })).getReader()
  let buffer = ''
  let terminal: Live | undefined
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += value
      if (buffer.length > 6_000_000) throw Error('Oversized response')
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      for (const line of lines) {
        if (terminal) throw Error('Conflicting agent results')
        const event = JSON.parse(line)
        if ('stage' in event) {
          if (
            Object.keys(event).length !== 1 ||
            !['Connecting to Nym', 'Reading transaction', 'Checking finality'].includes(event.stage)
          )
            throw Error('Unknown verification stage')
          stage(event.stage)
        } else if ('status' in event) {
          if (
            !['Hold for review', 'Unsupported', 'Unconfirmed'].includes(event.status) ||
            typeof event.message !== 'string' ||
            !event.message
          )
            throw Error('Unexpected agent status')
          throw new ReviewError(event.status, event.message)
        } else terminal = event
      }
    }
    if (buffer || !terminal) throw Error('Verification interrupted')
    return terminal
  } finally {
    void reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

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
  const { evidence, route } = await readResult(res.body, stage)
  signal.throwIfAborted()
  if (!completeRoute(route))
    throw new ReviewError('Unconfirmed', 'The Nym route could not be confirmed. Run a fresh check.')
  if (!Number.isSafeInteger(route.completedAt) || Math.abs(Date.now() - route.completedAt) > 30000)
    throw new ReviewError('Unconfirmed', 'The route proof has expired. Run a fresh Nym check.')
  const head = Number(quantity(evidence.finalizedHead.timestamp, 'Finalized head timestamp')) * 1000
  if (Math.abs(Date.now() - head) > 180000)
    throw new ReviewError(
      'Unconfirmed',
      'The finalized head is outside the review window. Check the clock and retry.',
    )
  const payment = verify(evidence, hash, 'live')
  return { payment, evidence, route }
}
