import { test } from 'node:test'
import assert from 'node:assert/strict'
import { completeRoute } from '../app/route.ts'
import { replayRoute } from './replay.ts'

test('both combined and split RPC traces allow only within-phase reordering', () => {
  const route = replayRoute()
  assert.ok(completeRoute(route))
  route.calls[1].ok = false
  assert.ok(!completeRoute(route))
  route.calls.splice(
    2,
    0,
    ...['eth_getTransactionReceipt', 'eth_getTransactionByHash'].map((method) => ({
      method,
      ms: 1,
      ok: true,
    })),
  )
  route.observer.requests = route.observer.dispatches = 10
  route.calls.splice(-2, 2, ...route.calls.slice(-2).reverse())
  assert.ok(completeRoute(route))
  route.calls[1].ok = true
  assert.ok(!completeRoute(route))
  route.calls[1].ok = false
  route.calls[2].method = 'eth_getTransactionByHash'
  assert.ok(!completeRoute(route))
})

test('missing metadata, negative timing or a job socket invalidate route proof', () => {
  const route = replayRoute()
  route.jobObserver.activeSockets++
  assert.ok(!completeRoute(route))
  route.jobObserver.activeSockets--
  route.calls[0].ms = -1
  assert.ok(!completeRoute(route))
  route.calls[0].ms = 0
  route.calls.pop()
  route.observer.requests--
  route.observer.dispatches--
  assert.ok(!completeRoute(route))
})
