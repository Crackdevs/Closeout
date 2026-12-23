// Test-only preloader for ONE local job. Never imported by the application.
// No replacement RPC, SDK response or server status. The only injected event
// is termination of the real SDK worker after dispatch of its first read.
import threads from 'node:worker_threads'
import { syncBuiltinESMExports } from 'node:module'
import { counters, observe, snapshot } from './observer.ts'

if (!process.send || !threads.isMainThread) throw new Error('Diagnostic child only')
const main = observe(counters(), false)
threads.Worker = new Proxy(threads.Worker, {
  construct(target, args) {
    const worker = Reflect.construct(target, args) as threads.Worker
    const memory = args[1]?.workerData?.memory
    if (!(memory instanceof SharedArrayBuffer)) return worker
    let replied = false
    worker.on('message', (packet) => {
      if (packet.id > 1 && !packet.digest) replied = true
    })
    const watch = setInterval(() => {
      if (!snapshot(memory).dispatches) return
      clearInterval(watch)
      setTimeout(() => {
        if (replied) return
        const atDispatch = snapshot(memory)
        process.stdout.write(
          `CLOSEOUT_INTERRUPT ${JSON.stringify({ afterDispatchMs: 250, pending: !replied, atDispatch, job: main.snapshot() })}\n`,
        )
        void worker.terminate()
      }, 250)
    }, 10)
    worker.once('exit', () => clearInterval(watch))
    return worker
  },
})
syncBuiltinESMExports()
