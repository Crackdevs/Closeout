import { useRef, useLayoutEffect, useState, type ReactNode } from 'react'
import { ArrowRight, Check, Copy, Download, X } from 'lucide-react'
import { format } from '../core/index.ts'
import f from '../fixtures/A.json'

export function money(n?: bigint) {
  if (n === undefined) return '—'
  const [whole, part = ''] = format(n).split('.')
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + part.padEnd(2, '0')
}
export const short = (s?: string) => (s ? s.slice(0, 6) + '…' + s.slice(-4) : '—')
export function download(name: string, text: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob([text], { type: name.endsWith('csv') ? 'text/csv' : 'application/json' }),
  )
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
export function CopyValue({ value, name = 'address' }: { value: string; name?: string }) {
  const [state, set] = useState('')
  return (
    <button
      className="copy icon"
      type="button"
      aria-label={state || 'Copy ' + name}
      title={state || 'Copy ' + name}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value)
          set('Copied')
        } catch {
          set('Select and copy manually')
        }
        setTimeout(() => set(''), 1800)
      }}
    >
      {state === 'Copied' ? <Check /> : <Copy />}
      <span aria-live="polite" className={state ? 'tooltip' : 'sr'}>
        {state}
      </span>
    </button>
  )
}
export function Drawer({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const element = ref.current
    const trigger = document.activeElement
    element?.showModal()
    return () => {
      // Close while still mounted so native focus restoration has a valid target.
      element?.close()
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog
      aria-labelledby="modal-name"
      ref={ref}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      onPointerDown={(event) => {
        if (
          event.target === event.currentTarget &&
          event.clientX < event.currentTarget.getBoundingClientRect().left
        )
          close()
      }}
    >
      <div className="drawer-head">
        <h2 id="modal-name">{title}</h2>
        <button type="button" className="icon" onClick={close} aria-label="Close panel">
          <X />
        </button>
      </div>
      <div className="drawer-body">{children}</div>
    </dialog>
  )
}
export function Guide({ start }: { start?: () => void }) {
  return (
    <>
      <h3 className="opening">The payment succeeded. Did the right people get paid?</h3>
      <p>
        Closeout checks a public BNB Smart Chain payout against a separate approval file. You don’t need a
        wallet. Closeout cannot sign or send payments.
      </p>
      <h3>Run a live review</h3>
      <p>In the Closeout source folder, use PowerShell with Node 24.24 and npm installed.</p>
      <pre>npm ci{'\n'}npm start</pre>
      <p>
        Open <code>http://127.0.0.1:43156</code>, choose Start local review, and load the public example or
        your own CSV and hash. Only the public hash goes to the agent.
      </p>
      {start && (
        <button className="primary" type="button" onClick={start}>
          Start local review <ArrowRight />
        </button>
      )}
      <h3>Practice files</h3>
      <p>
        The approval list and unsigned proposal were reconstructed from the public transaction. They are
        illustrative. The payer’s actual records are unknown.
      </p>
      <div className="stack">
        {['approved.csv', 'changed.csv', 'swapped.csv', 'invalid.csv', 'proposal.json'].map((file) => (
          <button key={file} type="button" onClick={() => download(file, examples[file])}>
            <Download />
            {file === 'proposal.json' ? 'Reconstructed proposal' : file}
          </button>
        ))}
      </div>
      <p>Public transaction</p>
      <div className="codebox">
        <code>{f.txData.hash}</code>
        <CopyValue name="transaction hash" value={f.txData.hash} />
      </div>
      <h3>What stays private</h3>
      <p>
        The recorded example uses bundled data. A website host can see your visit and IP address. The local
        agent uses Nym for RPC reads. The provider sees the exit address, timing, public hash and
        participants. Nym’s directory and entry gateway can see your network address. The exit can observe
        destinations and traffic patterns.
      </p>
      <p>
        Expected values, files, labels and decisions stay in your browser. An exported file contains sensitive
        details. Keep it private. The RPC provider is trusted for canonical history and finality. Unavailable
        evidence never warrants a second payment.
      </p>
    </>
  )
}
import approved from '../public/examples/approved.csv?raw'
import changed from '../public/examples/changed.csv?raw'
import swapped from '../public/examples/swapped.csv?raw'
import proposalText from '../public/examples/proposal.json?raw'
import invalid from '../public/examples/invalid.csv?raw'
export const examples: Record<string, string> = {
  'approved.csv': approved,
  'changed.csv': changed,
  'swapped.csv': swapped,
  'invalid.csv': invalid,
  'proposal.json': proposalText,
}
