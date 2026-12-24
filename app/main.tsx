import { createRoot } from 'react-dom/client'
import { useMemo, useRef, useState } from 'react'
import { ChevronRight, ArrowLeft, ArrowUpRight, Menu, Plus } from 'lucide-react'
import f from '../fixtures/A.json'
import { compare, parseCSV, verify } from '../core/index.ts'
import { Drawer, examples, Guide, Setup } from './common.tsx'
import { Statement } from './Statement.tsx'
import { Report } from './Report.tsx'
import { Local } from './Local.tsx'
import { local } from './api.ts'
import './style.css'
import './responsive.css'
import './panels.css'
import './motion.css'
import './phone.css'

const payment = verify(f, f.txData.hash, 'archived')

function Brand() {
  return (
    <div className="wordmark">
      <svg viewBox="0 0 40 40" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.35">
        <path d="M35.8 12A17.7 17.7 0 1 0 35.8 28" />
        <path d="M32 14A13.4 13.4 0 1 0 32 26" />
        <path d="M28.1 16A9.1 9.1 0 1 0 28.1 24" />
        <path d="M20 18.8h18v2.4H20z" stroke="none" fill="currentColor" />
      </svg>
      <span>Closeout</span>
    </div>
  )
}
function App() {
  const [review, setReview] = useState(false)
  const [scenario, change] = useState<'approved' | 'changed' | 'swapped'>('approved')
  const [panel, setPanel] = useState<'guide' | 'report' | 'menu' | 'setup' | null>(null)
  const [drawer, setDrawer] = useState(false)
  const [busy, setBusy] = useState(false)
  const menu = useRef<HTMLButtonElement>(null)
  const [fromMenu, setFromMenu] = useState(false)
  const close = () => {
    setPanel(null)
    if (fromMenu) requestAnimationFrame(() => menu.current?.focus({ preventScroll: true }))
    setFromMenu(false)
  }
  const start = () => {
    close()
    setReview(true)
    window.scrollTo(0, 0)
  }
  const open = () => setPanel('guide')
  const rows = useMemo(() => compare(parseCSV(examples[scenario + '.csv']), payment.payouts), [scenario])

  const navigation = (
    <nav aria-label="Workspace">
      {local && (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            if (!review) start()
            close()
            setDrawer(true)
          }}
        >
          Local history
          <ChevronRight />
        </button>
      )}
      <button type="button" onClick={() => setPanel('report')}>
        Nym routing report
        <ChevronRight />
      </button>
      <button type="button" onClick={open}>
        Review guide
        <ChevronRight />
      </button>
    </nav>
  )
  return (
    <>
      <header>
        <div className="wrap top">
          <Brand />
          <div className="mode">{review ? 'Local agent' : 'Recorded example'}</div>
          {navigation}
          {review ? (
            <button
              type="button"
              className="back"
              aria-label="Recorded example"
              disabled={busy}
              onClick={() => {
                setReview(false)
                change('approved')
                window.scrollTo(0, 0)
              }}
            >
              <ArrowLeft />{' '}
              <span>
                <span className="full-label">Recorded </span>example
              </span>
            </button>
          ) : local ? (
            <button type="button" className="primary" aria-label="Start local review" onClick={start}>
              <Plus />
              <span>
                <span className="full-label">Start </span>local review
              </span>
            </button>
          ) : (
            <button
              type="button"
              className="primary"
              aria-label="How to run live"
              aria-haspopup="dialog"
              onClick={() => setPanel('setup')}
            >
              <span>How to run live</span>
              <ArrowUpRight />
            </button>
          )}
          <button
            type="button"
            className="icon menu"
            aria-label="Open navigation"
            aria-expanded={panel === 'menu'}
            aria-haspopup="dialog"
            ref={menu}
            onClick={() => {
              setFromMenu(true)
              setPanel('menu')
            }}
          >
            <Menu />
          </button>
        </div>
      </header>
      <main className="wrap" key={review ? 'local' : 'example'}>
        {review ? (
          <Local guide={open} drawer={drawer} setDrawer={setDrawer} setBusy={setBusy} />
        ) : (
          <Statement p={payment} rows={rows} scenario={scenario} change={change} />
        )}
      </main>
      {panel === 'menu' && (
        <Drawer kind="menu" key="menu" title="Navigation" close={close}>
          {navigation}
        </Drawer>
      )}
      {panel === 'setup' && (
        <Drawer key="setup" title="Run a live review" close={close}>
          <Setup />
        </Drawer>
      )}
      {panel === 'guide' && (
        <Drawer key="guide" title="Review guide" close={close} fromMenu={fromMenu}>
          <Guide start={local && !review ? start : undefined} />
        </Drawer>
      )}
      {panel === 'report' && (
        <Drawer key="report" title="Nym routing report" close={close} fromMenu={fromMenu}>
          <Report />
        </Drawer>
      )}
    </>
  )
}
const root = document.getElementById('root')
if (root) createRoot(root).render(<App />)
