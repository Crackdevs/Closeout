// Public fixture only. Exercise the same process boundary used by the agent.
import { execFile, fork } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fixtureId } from './diagnose-flows.ts'
import type { check } from '../agent/job.ts'

const events: string[] = []
const child = fork(new URL('../agent/job.ts', import.meta.url), [], {
  execArgv: [],
  stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
})
const output = new URL('../reports/job.ndjson', import.meta.url)
const started = new Date().toISOString()
const independent = process.platform === 'win32' && process.argv.includes('--windows')
const windowsSample = independent
  ? promisify(execFile)(
      'pwsh.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-File',
        fileURLToPath(new URL('./observe-tcp.ps1', import.meta.url)),
        String(child.pid),
      ],
      { windowsHide: true },
    )
      .then(({ stdout }) => JSON.parse(stdout))
      .catch(() => null)
  : undefined
const timeout = setTimeout(() => child.kill(), 330000)
child.once('exit', () => clearTimeout(timeout))
child.on(
  'message',
  async (message: Awaited<ReturnType<typeof check>> | { stage: string } | { status: string }) => {
    if ('stage' in message) {
      events.push(message.stage)
      return
    }
    const ok = 'evidence' in message && message.evidence.txData.hash === fixtureId
    const result = {
      started,
      at: new Date().toISOString(),
      command: independent ? 'node network/diagnose-job.ts --windows' : 'node network/diagnose-job.ts',
      fixture: 'A',
      node: process.version,
      events,
      ok,
      route: ok ? message.route : undefined,
      windows: await windowsSample,
    }
    mkdirSync(new URL('../reports/', import.meta.url), { recursive: true })
    writeFileSync(output, `${JSON.stringify(result)}\n`, { flag: 'a' })
    console.log(result)
    process.exitCode = ok ? 0 : 1
  },
)
child.send(fixtureId)
