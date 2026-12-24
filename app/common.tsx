import { useRef, useLayoutEffect, useState, type ReactNode } from 'react'
import { ArrowRight, Check, Copy, Download, X } from 'lucide-react'
import { local } from './api.ts'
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
  const timer = useRef<number>(undefined)
  const requestId = useRef(0)
  useLayoutEffect(
    () => () => {
      requestId.current++
      window.clearTimeout(timer.current)
    },
    [],
  )
  return (
    <button
      className="copy icon"
      type="button"
      aria-label={state || 'Copy ' + name}
      title={state ? undefined : 'Copy ' + name}
      onClick={async () => {
        const id = ++requestId.current
        window.clearTimeout(timer.current)
        set('')
        let message = 'Copied'
        try {
          await navigator.clipboard.writeText(value)
        } catch {
          message = 'Select and copy manually'
        }
        if (requestId.current !== id) return
        set(message)
        timer.current = window.setTimeout(() => set(''), 1800)
      }}
    >
      {state === 'Copied' ? <Check className="copied" /> : <Copy />}
      <span aria-live="polite" className={state ? 'tooltip' : 'sr'}>
        {state}
      </span>
    </button>
  )
}
function isBackdrop(event: React.MouseEvent<HTMLDialogElement>) {
  const rect = event.currentTarget.getBoundingClientRect()
  return (
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom
  )
}

export function Drawer({
  title,
  kind,
  onStep,
  stepIndex,
  fromMenu = false,
  close,
  children,
}: {
  title: string
  kind?: 'menu' | 'recipient' | 'evidence'
  onStep?: (direction: number) => void
  stepIndex?: number
  fromMenu?: boolean
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const outside = useRef(false)
  useLayoutEffect(() => {
    const sheet = ref.current
    if (!onStep || !sheet) return
    let start: { x: number; y: number; time: number } | undefined
    const cancel = () => {
      start = undefined
    }
    const begin = (event: TouchEvent) => {
      cancel()
      if (
        event.touches.length !== 1 ||
        !(event.target instanceof Element) ||
        !event.target.closest('.inspection') ||
        event.target.closest('button, summary, details, code, .codebox') ||
        (window.visualViewport?.scale ?? 1) > 1 ||
        window.getSelection()?.toString()
      )
        return
      const { clientX: x, clientY: y } = event.touches[0]
      if (x > 26 && x < window.innerWidth - 26) start = { x, y, time: event.timeStamp }
    }
    // Only claim a clear horizontal gesture. Native fling handling would otherwise
    // swallow the next tap, even after the new recipient is already on screen.
    const move = (event: TouchEvent) => {
      if (!start || event.touches.length !== 1) return cancel()
      const touch = event.touches[0]
      const dx = Math.abs(touch.clientX - start.x)
      const dy = Math.abs(touch.clientY - start.y)
      if (dy > 10 && dy * 2.5 >= dx) return cancel()
      if (dx > 12 && dx > dy * 2.5 && event.cancelable) event.preventDefault()
    }
    const end = (event: TouchEvent) => {
      const origin = start
      cancel()
      if (
        !origin ||
        event.touches.length ||
        event.timeStamp - origin.time > 650 ||
        window.getSelection()?.toString() ||
        sheet.dataset.closing
      )
        return
      const touch = event.changedTouches[0]
      const dx = touch.clientX - origin.x
      const dy = touch.clientY - origin.y
      if (Math.abs(dx) >= 56 && Math.abs(dx) > Math.abs(dy) * 2.5) onStep(dx < 0 ? 1 : -1)
    }
    sheet.addEventListener('touchstart', begin, { passive: true })
    sheet.addEventListener('touchmove', move, { passive: false })
    sheet.addEventListener('touchcancel', cancel)
    sheet.addEventListener('touchend', end)
    return () => {
      sheet.removeEventListener('touchstart', begin)
      sheet.removeEventListener('touchmove', move)
      sheet.removeEventListener('touchcancel', cancel)
      sheet.removeEventListener('touchend', end)
    }
  }, [onStep])
  const dismiss = () => {
    const sheet = ref.current
    if (!sheet || sheet.dataset.closing) return
    sheet.dataset.closing = 'true'
    // Keep focus and pointer events in the native modal through dismissal.
    // No timer or wait in reduced motion, or if the browser skipped the transition.
    const exit = sheet.getAnimations().filter((a) => a instanceof CSSTransition)
    if (!exit.length) return close()
    void Promise.allSettled(exit.map((a) => a.finished)).then(() => {
      if (sheet.open) close()
    })
  }
  useLayoutEffect(() => {
    const element = ref.current
    const trigger = document.activeElement
    // Use the actual scrollbar width so overlay scrollbars don't leave a gap.
    const root = document.documentElement
    root.style.setProperty('--scrollbar-gap', window.innerWidth - root.clientWidth + 'px')
    element?.showModal()

    // A disclosure at the foot of a phone screen can open entirely below it.
    // Reveal the missing portion once the native expansion has settled.
    const reveal = async (event: Event) => {
      const fold = event.target
      if (
        !element ||
        !(fold instanceof HTMLDetailsElement) ||
        !fold.open ||
        !window.matchMedia('(max-width: 760px), (pointer: coarse)').matches
      )
        return
      const anchor = fold.querySelector('summary')
      const before = element.scrollTop
      const turns = anchor?.getAnimations({ subtree: true }) ?? []
      await Promise.allSettled(turns.map((animation) => animation.finished))
      if (!fold.open || !element.open || !fold.isConnected || Math.abs(element.scrollTop - before) > 2) return
      const footer = element.querySelector('.stepper')
      const head = element.querySelector('.drawer-head')
      const top = head?.getBoundingClientRect().bottom ?? 0
      const bottom = Math.min(
        element.getBoundingClientRect().bottom,
        footer && getComputedStyle(footer).position === 'sticky'
          ? footer.getBoundingClientRect().top
          : Infinity,
      )
      const bounds = fold.getBoundingClientRect()
      const dy = Math.min(bounds.top - top - 6, bounds.bottom - bottom + 12)
      if (dy > 1)
        element.scrollBy({
          top: dy,
          behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
        })
    }
    element?.addEventListener('toggle', reveal, true)
    return () => {
      element?.removeEventListener('toggle', reveal, true)
      // Close while still mounted so native focus restoration has a valid target.
      element?.close()
      root.style.removeProperty('--scrollbar-gap')
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [])
  useLayoutEffect(() => {
    const sheet = ref.current
    if (!sheet || stepIndex === undefined) return
    sheet.scrollTop = 0
    // At either end, the control just used can become disabled and lose focus.
    if (!sheet.contains(document.activeElement) || document.activeElement?.matches(':disabled')) {
      sheet.querySelector<HTMLElement>('.stepper button:enabled')?.focus({ preventScroll: true })
    }
  }, [stepIndex])
  return (
    <dialog
      data-from-menu={fromMenu || undefined}
      onClickCapture={(event) => {
        if (!ref.current?.dataset.closing) return
        event.preventDefault()
        event.stopPropagation()
      }}
      aria-labelledby="modal-name"
      className={kind ? 'drawer-' + kind : undefined}
      onKeyDown={(e) => {
        if (e.currentTarget.dataset.closing) return
        if (!onStep || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          onStep(e.key === 'ArrowLeft' ? -1 : 1)
        }
      }}
      ref={ref}
      onCancel={(event) => {
        event.preventDefault()
        dismiss()
      }}
      onPointerDown={(event) => {
        outside.current = event.target === event.currentTarget && isBackdrop(event)
      }}
      onClick={(event) => {
        if (outside.current && event.target === event.currentTarget && isBackdrop(event)) dismiss()
        outside.current = false
      }}
    >
      <div className="drawer-head">
        <h2 id="modal-name">{title}</h2>
        <button type="button" className="icon" onClick={dismiss} aria-label="Close panel">
          <X />
        </button>
      </div>
      <div className="drawer-body">{children}</div>
    </dialog>
  )
}
export function Guide({ start }: { start?: () => void }) {
  const files = [
    ['approved.csv', 'Original approvals'],
    ['changed.csv', 'One wallet changed'],
    ['swapped.csv', 'Two amounts swapped'],
    ['invalid.csv', 'Invalid rows'],
    ['proposal.json', 'Reconstructed proposal'],
  ]
  return (
    <div className="guide">
      <h3 className="opening">
        The payment succeeded.
        <br />
        Did the right people get paid?
      </h3>
      <p>
        Compare recipients and amounts with the list you approved. Closeout is read-only. It can’t sign
        transactions or send funds.
      </p>
      <section>
        <h3>{local ? 'Review your own payment' : 'Run a live review'}</h3>
        {!local && (
          <>
            <p>
              The recorded example works offline. For a fresh check, run these commands in the Closeout source
              folder with Node 24.24 and npm installed.
            </p>
            <div className="commands">
              <pre>{'npm ci\nnpm start'}</pre>
              <CopyValue value={'npm ci\nnpm start'} name="setup commands" />
            </div>
            <p>
              Open <code>http://127.0.0.1:43156</code> and select{' '}
              <b className="review-instruction">
                <span>Start </span>local review
              </b>
              .
            </p>
          </>
        )}
        <p>
          Enter a BNB Smart Chain transaction hash and load your approved CSV. For a proposal, choose{' '}
          <b>Before signing</b> and load the unsigned transaction instead.
        </p>
        <details className="fold">
          <summary>Approval file format</summary>
          <p>
            Use one unique reference and wallet per row. Enter USDT amounts as decimals with up to 18 places.
          </p>
          <div className="codebox">
            <code>reference,recipient,amount</code>
            <CopyValue value="reference,recipient,amount" name="CSV header" />
          </div>
        </details>
        {start && (
          <button className="primary" type="button" onClick={start}>
            Start local review <ArrowRight />
          </button>
        )}
      </section>
      <section>
        <h3>Practice files</h3>
        <p>
          The original approvals and proposal are unknown. These practice files were reconstructed from the
          public transaction.
        </p>
        <div className="stack">
          {files.map(([file, label]) => (
            <button key={file} type="button" onClick={() => download(file, examples[file])}>
              <span>{label}</span>
              <code>{file}</code>
              <Download />
            </button>
          ))}
        </div>
        <h4>Public transaction</h4>
        <div className="codebox">
          <code>{f.txData.hash}</code>
          <CopyValue name="transaction hash" value={f.txData.hash} />
        </div>
      </section>
      <section>
        <h3>Privacy and trust</h3>
        <p>
          Your files, labels and decisions stay in this browser. Keep exported reviews private. Only the
          public hash goes to the local agent for a Nym lookup.
        </p>
        <details className="fold">
          <summary>Who can see the request?</summary>
          <p>
            A website host can see your visit and IP address. Nym’s directory and entry gateway can see your
            network address. The exit can observe destinations and traffic patterns.
          </p>
          <p>
            The RPC provider sees the exit address, timing, public hash and participants. Closeout relies on
            that provider for canonical history and finality.
          </p>
        </details>
        <p>If evidence is unavailable, check again through Nym before deciding whether to pay.</p>
      </section>
    </div>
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
