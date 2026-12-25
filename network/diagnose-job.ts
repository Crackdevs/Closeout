// Public fixture only. Exercise the same process boundary used by the agent.
import { execFile, fork, type ChildProcess } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fixtureId } from './diagnose-flows.ts'
import type { check } from '../agent/job.ts'

type JobResponse = Awaited<ReturnType<typeof check>> | { stage: string } | { status: string }
type Observation = {
  events: string[]
  ok: boolean
  failure?: 'timeout' | 'job unavailable' | 'job exited' | 'verification failed'
  route?: Awaited<ReturnType<typeof check>>['route']
}

// Exiting before the final IPC message is a failed measurement. Capture only
// the fixed public example and sanitized counters, never a raw IPC error.
export function observeJob(child: ChildProcess, deadline = 330000) {
  return new Promise<Observation>((resolve) => {
    const events: string[] = []
    const timer = setTimeout(() => {
      finish('timeout')
      child.kill()
    }, deadline)
    function finish(failure?: Observation['failure'], route?: Observation['route']) {
      clearTimeout(timer)
      child.off('message', message)
      resolve({ events, ok: !!route && !failure, failure, route })
    }
    function message(value: JobResponse) {
      if (!value || typeof value !== 'object') finish('verification failed')
      else if (
        'stage' in value &&
        ['Connecting to Nym', 'Reading transaction', 'Checking finality'].includes(value.stage)
      )
        events.push(value.stage)
      else if ('evidence' in value && value.evidence?.txData?.hash === fixtureId && value.route)
        finish(undefined, value.route)
      else finish('verification failed')
    }
    child.once('error', () => finish('job unavailable'))
    child.once('exit', () => finish('job exited'))
    child.on('message', message)
    try {
      child.send(fixtureId)
    } catch {
      finish('job unavailable')
      child.kill()
    }
  })
}

if (import.meta.main) {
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
  const observation = await observeJob(child)
  const result = {
    started,
    at: new Date().toISOString(),
    command: independent ? 'node network/diagnose-job.ts --windows' : 'node network/diagnose-job.ts',
    fixture: 'A',
    node: process.version,
    ...observation,
    windows: await windowsSample,
  }
  mkdirSync(new URL('../reports/', import.meta.url), { recursive: true })
  writeFileSync(output, `${JSON.stringify(result)}\n`, { flag: 'a' })
  console.log(result)
  process.exitCode = observation.ok ? 0 : 1
}
