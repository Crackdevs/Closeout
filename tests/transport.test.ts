import assert from 'node:assert/strict'
import type { ChildProcess } from 'node:child_process'
import { EventEmitter } from 'node:events'
import test from 'node:test'
import { localControl } from '../network/observer-control.ts'
import { cleanRoute, counters, snapshot } from '../network/observer.ts'
import { fixtureId, measure, median, summarize } from '../network/diagnose-flows.ts'
import { observeJob } from '../network/diagnose-job.ts'
import { allowed, startWorker } from '../network/transport.ts'

test('RPC allowlist rejects mutable calls, excess parameters, unrelated contracts and URLs', () => {
  const token = '0x55d398326f99059ff775485246999027b3197955'
  const decimals = { to: token, data: '0x313ce567' }
  assert.ok(allowed('eth_call', [decimals, 'latest']))
  assert.ok(!allowed('eth_call', [{ ...decimals, ref: 'internal' }, 'latest']))
  assert.ok(!allowed('eth_call', [{ ...decimals, to: `0x${'a'.repeat(40)}` }, 'latest']))
  assert.ok(!allowed('eth_sendTransaction', [decimals]))
  assert.ok(!allowed('eth_chainId', ['unexpected']))
  assert.ok(!allowed('eth_getTransactionByHash', ['https://example.invalid']))
  assert.ok(!allowed('eth_getBlockByNumber', ['latest', true]))
})

test('loopback canary detects reuse of one socket and blocks all direct paths in a worker', async () => {
  const event = await localControl()
  assert.deepEqual(event.server, { connections: 1, requests: 2 })
  assert.equal(event.main.loopbackSockets, 1)
  assert.equal(event.main.httpRequests, 2)
  assert.equal(event.worker.refusals, 3)
  assert.equal(event.worker.stats.blocked, 3)
  assert.equal(event.worker.stats.loopbackSockets, 0)
})

test('a startup deadline never yields a usable RPC route', async () => {
  await assert.rejects(
    startWorker(true, 100, 1),
    (e: Error & { stats: { protectedTCP: number; dispatches: number } }) => {
      assert.match(e.message, /timeout/)
      assert.equal(e.stats.dispatches, 0)
      assert.equal(e.stats.protectedTCP, 0)
      return true
    },
  )
})

test('route evidence requires both setup destinations and excludes late off-route activity', () => {
  const observed = { ...snapshot(counters()), threads: 1, topologyTCP: 1, gatewayTCP: 1 }
  assert.ok(cleanRoute(observed))
  for (const key of ['threads', 'topologyTCP', 'gatewayTCP']) {
    assert.equal(cleanRoute({ ...observed, [key]: 0 }), false, key)
  }
  for (const key of [
    'blocked',
    'protectedTCP',
    'protectedHTTP',
    'protectedDNS',
    'otherTCP',
    'loopbackSockets',
    'udp',
  ]) {
    assert.equal(cleanRoute({ ...observed, [key]: 1 }), false, key)
  }
})

test('timing summaries count failures and never turn a timeout into a direct retry', async () => {
  let calls = 0
  const rows = await measure(async () => {
    calls++
    throw new Error('Nym timeout')
  })
  assert.equal(calls, 1)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].outcome, 'timeout')
  const summary = summarize(rows)
  assert.equal(summary[0].medianMs, null)
  assert.equal(summary[0].timeouts, 1)
  assert.equal(summary[0].failed, 1)
  assert.equal(median([9, 5, 1, 2]), 3.5)
})

test('public job diagnostic records early exit, timeout and startup failure without private errors', async () => {
  function control() {
    const sent: string[] = []
    let stopped = false
    const worker = Object.assign(new EventEmitter(), {
      send(hash: string) {
        sent.push(hash)
      },
      kill() {
        stopped = true
      },
    }) as ChildProcess
    return { worker, sent, stopped: () => stopped }
  }
  for (const failure of ['job exited', 'job unavailable', 'verification failed', 'timeout']) {
    const { worker, sent, stopped } = control()
    const task = observeJob(worker, 10)
    worker.emit('message', { stage: 'Connecting to Nym' })
    if (failure === 'job exited') worker.emit('exit', 1)
    if (failure === 'job unavailable') worker.emit('error', Error('private detail'))
    if (failure === 'verification failed')
      worker.emit('message', { status: 'Unconfirmed', message: 'private detail' })
    const result = await task
    assert.equal(result.ok, false)
    assert.equal(result.failure, failure)
    assert.deepEqual(result.events, ['Connecting to Nym'])
    assert.deepEqual(sent, [fixtureId])
    assert.equal(stopped(), failure === 'timeout')
    assert.doesNotMatch(JSON.stringify(result), /private detail/)
  }
  const { worker } = control()
  const task = observeJob(worker, 10)
  worker.emit('message', { evidence: { txData: { hash: fixtureId } }, route: { elapsedMs: 3 } })
  worker.emit('exit', 0)
  assert.equal((await task).ok, true)
})
