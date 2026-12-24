import { Agent, createServer, get } from 'node:http'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { once } from 'node:events'
import { Socket } from 'node:net'
import { mkdirSync, writeFileSync } from 'node:fs'
import { observe, counters } from './observer.ts'

if (parentPort && workerData?.control) {
  const guard = observe(counters(), true)
  let refusals = 0
  const url = workerData.control
  for (const attempt of [
    () => fetch(url),
    () => new WebSocket(url.replace('http:', 'ws:')),
    () => new Socket().connect({ host: '127.0.0.1', port: Number(new URL(url).port) }),
  ]) {
    try {
      await attempt()
    } catch {
      refusals++
    }
  }
  parentPort.postMessage({ refusals, stats: guard.snapshot() })
}

export async function localControl() {
  const detector = observe(counters(), false)
  let connections = 0,
    requests = 0
  const server = createServer((_, res) => {
    requests++
    res.end('test')
  })
  server.on('connection', () => {
    connections++
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const agent = new Agent({ keepAlive: true, maxSockets: 1 })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No loopback port')
  const url = `http://127.0.0.1:${address.port}/`
  try {
    for (let i = 0; i < 2; i++) {
      await new Promise<void>((resolve, reject) => {
        get(url, { agent }, (res) => {
          res.on('end', resolve)
          res.resume()
        }).on('error', reject)
      })
    }
    const worker = new Worker(new URL(import.meta.url), { workerData: { control: url }, execArgv: [] })
    const [workerControl] = await once(worker, 'message')
    await worker.terminate()
    return {
      at: new Date().toISOString(),
      node: process.version,
      command: 'node network/observer-control.ts',
      server: { connections, requests },
      main: detector.snapshot(),
      worker: workerControl,
    }
  } finally {
    agent.destroy()
    server.close()
  }
}
// This file is also the worker entry point, where import.meta.main can be true.
// Only the parent may launch the loopback server and write the CLI report.
if (isMainThread && import.meta.main) {
  const sample = await localControl()
  mkdirSync(new URL('../reports/', import.meta.url), { recursive: true })
  writeFileSync(new URL('../reports/controls.json', import.meta.url), JSON.stringify(sample, null, 2))
  console.log(sample)
}
