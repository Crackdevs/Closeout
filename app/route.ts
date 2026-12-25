import type { check } from '../agent/job.ts'
import type { snapshot } from '../network/observer.ts'

type Route = Awaited<ReturnType<typeof check>>['route'] & { jobObserver?: ReturnType<typeof snapshot> }
type Counters = ReturnType<typeof snapshot>
const noBypass = (s: Counters) =>
  s.blocked === 0 &&
  s.protectedTCP === 0 &&
  s.protectedHTTP === 0 &&
  s.protectedDNS === 0 &&
  s.otherTCP === 0 &&
  s.loopbackSockets === 0 &&
  s.udp === 0

const tail = [
  'eth_getBlockByNumber',
  'eth_getBlockByNumber',
  'eth_getCode',
  'eth_getCode',
  'eth_getCode',
  'eth_call',
]
const combined = ['eth_chainId', 'eth_getTransactionDataAndReceipt']
const single = [...combined, ...tail]
const split = [...combined, 'eth_getTransactionByHash', 'eth_getTransactionReceipt', ...tail]
const duration = (ms: number) => Number.isSafeInteger(ms) && ms >= 0

// The trusted agent enforces the route. Reject incomplete or inconsistent
// summaries at the browser boundary, including an old or interrupted agent.
export function completeRoute(route: Route) {
  const { observer: sdk, jobObserver: job, calls } = route
  if (!job || !sdk || !Array.isArray(calls)) return false
  if (
    !noBypass(job) ||
    job.threads !== 1 ||
    job.setupSockets !== 0 ||
    job.activeSockets !== 0 ||
    job.httpRequests !== 0 ||
    job.undiciRequests !== 0
  )
    return false
  if (
    !noBypass(sdk) ||
    sdk.threads !== 1 ||
    sdk.state !== 'ready' ||
    !Number.isSafeInteger(sdk.topologyTCP) ||
    sdk.topologyTCP < 1 ||
    !Number.isSafeInteger(sdk.gatewayTCP) ||
    sdk.gatewayTCP < 1 ||
    sdk.requests !== calls.length ||
    sdk.dispatches !== calls.length
  )
    return false
  if (!duration(route.setupMs) || !duration(route.elapsedMs) || route.setupMs > route.elapsedMs) return false
  // Parallel reads finish in arbitrary order within a phase. A split read
  // is permissible only after the agent gets method-not-found on the combined call.
  const expected = calls.length === split.length ? split : single
  if (calls.length !== expected.length) return false
  for (const [i, call] of calls.entries()) {
    const shouldPass = expected === single || i !== 1
    if (!call || !duration(call.ms) || call.ok !== shouldPass) return false
    if (i < 2 && call.method !== combined[i]) return false
  }
  for (let i = 2; i < calls.length; i += 2) {
    const a = calls[i].method,
      b = calls[i + 1].method
    const x = expected[i],
      y = expected[i + 1]
    if (!((a === x && b === y) || (a === y && b === x))) return false
  }
  return true
}
