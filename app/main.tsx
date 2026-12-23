import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  ChevronRight,
  CirclePlay,
  Files,
  History,
  Menu,
  MonitorCheck,
  Network,
  Plus,
  ShieldCheck,
} from 'lucide-react'
import f from '../fixtures/A.json'
import { compare, parseCSV, verify } from '../core/index.ts'
import { Drawer, examples, Guide } from './common.tsx'
import { Statement, NetworkIcon } from './Statement.tsx'
import { Report } from './Report.tsx'
import { Local } from './Local.tsx'
import { local } from './api.ts'
import './style.css'
import './responsive.css'

const payment = verify(f, f.txData.hash, 'archived')
function Brand() {
  return (
    <div className="wordmark">
      <svg aria-hidden="true" viewBox="0 0 36 36" fill="none" width="34" height="34">
        <path fill="#a5bbff" d="M2 10 18 1l16 9-8 4.5-8-4.5-8 4.5Z" />
        <path fill="#708fff" d="M2 10v16l8-4.5v-7Z" />
        <path fill="#fff" d="m2 26 8-4.5 8 4.5 8-4.5 8 4.5-16 9Z" />
        <path fill="#c3d0ff" d="m14 17.5 4-2.25 4 2.25-4 2.25Z" />
      </svg>
      Closeout
    </div>
  )
}
function App() {
  const [review, setReview] = useState(false)
  const [scenario, change] = useState<'approved' | 'changed' | 'swapped'>('approved')
  const [panel, setPanel] = useState<'guide' | 'report' | 'menu' | null>(null)
  const [drawer, setDrawer] = useState(false)
  const [busy, setBusy] = useState(false)
  const close = () => setPanel(null)
  const start = () => {
    close()
    setReview(true)
    window.scrollTo(0, 0)
  }
  const open = () => setPanel('guide')
  const rows = compare(parseCSV(examples[scenario + '.csv']), payment.payouts)
  const navigation = (
    <nav aria-label="Workspace">
      <div className="group-label">Workspace</div>
      <button
        className="current"
        type="button"
        aria-current="page"
        onClick={() => {
          close()
          window.scrollTo(0, 0)
        }}
      >
        <Files />
        Payment review
      </button>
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
          <History />
          Local history
        </button>
      )}
      <div className="group-label">Resources</div>
      <button type="button" onClick={() => setPanel('report')}>
        <Network />
        Nym routing report
      </button>
      <button type="button" onClick={open}>
        <BookOpen />
        Review guide
      </button>
      <div className="chain">
        <NetworkIcon />
        <div>
          BNB Smart Chain<small>Mainnet · Read only</small>
        </div>
      </div>
    </nav>
  )
  return (
    <>
      <aside className="sidebar">
        <Brand />
        {navigation}
      </aside>
      <div className="sheet" id="review">
        <header>
          <div className="wrap top">
            <button
              type="button"
              className="icon menu"
              aria-label="Open navigation"
              onClick={() => setPanel('menu')}
            >
              <Menu />
            </button>
            <div className="small-brand">
              <Brand />
            </div>
            <div className="crumb">
              Payment review{' '}
              {!review && (
                <>
                  <ChevronRight /> <span>CO-0001</span>
                </>
              )}
            </div>
            <div className="mode">
              {review ? <MonitorCheck /> : <CirclePlay />}
              {review ? 'Local agent' : 'Recorded example'}
            </div>
            {review ? (
              <button
                type="button"
                className="back"
                disabled={busy}
                onClick={() => {
                  setReview(false)
                  change('approved')
                  window.scrollTo(0, 0)
                }}
              >
                <ArrowLeft />
                Recorded example
              </button>
            ) : local ? (
              <button type="button" className="primary" onClick={start}>
                <Plus />
                Start local review
              </button>
            ) : (
              <button type="button" className="primary" onClick={open}>
                How to run live
                <ArrowUpRight />
              </button>
            )}
          </div>
        </header>
        <main className="wrap">
          <div className="compact-context">
            {!review && (
              <>
                CO-0001 <span> / </span>
                <span className="tablet-label">Payment review</span>
                <span className="phone-label">Recorded example</span>
              </>
            )}
          </div>
          {review ? (
            <Local guide={open} drawer={drawer} setDrawer={setDrawer} setBusy={setBusy} />
          ) : (
            <Statement p={payment} rows={rows} scenario={scenario} change={change} />
          )}
          <footer>
            <span>
              <ShieldCheck />
              Read-only · No wallet connection
            </span>
            <button type="button" className="text" onClick={open}>
              Privacy &amp; review guide <ChevronRight />
            </button>
          </footer>
        </main>
      </div>
      {panel === 'menu' && (
        <Drawer key="menu" title="Navigation" close={close}>
          {navigation}
        </Drawer>
      )}
      {panel === 'guide' && (
        <Drawer key="guide" title="Review guide" close={close}>
          <Guide start={local && !review ? start : undefined} />
        </Drawer>
      )}
      {panel === 'report' && (
        <Drawer key="report" title="Nym routing report" close={close}>
          <Report />
        </Drawer>
      )}
    </>
  )
}
const root = document.getElementById('root')
if (root) createRoot(root).render(<App />)
