import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import { ArrowLeft, ArrowRight, BookOpen, CirclePlay, MonitorCheck } from 'lucide-react'
import f from '../fixtures/A.json'
import { compare, parseCSV, verify } from '../core/index.ts'
import { Drawer, examples, Guide } from './common.tsx'
import { Statement, Privacy } from './Statement.tsx'
import { Local } from './Local.tsx'
import { local } from './api.ts'
import './style.css'
import './responsive.css'

const payment = verify(f, f.txData.hash, 'archived')
function Brand() {
  return (
    <div className="wordmark">
      <svg width="35" height="35" viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M31 8.5A15.5 15.5 0 1 0 32 26l-6.6-4A8 8 0 1 1 25 13Z" fill="#07594e" />
        <path d="m14.7 16.9 4.9 4.9L33 8.4" stroke="#23856E" strokeWidth="4.5" strokeLinejoin="miter" />
      </svg>
      Closeout
    </div>
  )
}
function App() {
  const [review, setReview] = useState(false)
  const [scenario, change] = useState<'approved' | 'changed' | 'swapped'>('approved')
  const [guide, setGuide] = useState(false)
  const start = () => {
    setGuide(false)
    setReview(true)
    window.scrollTo(0, 0)
  }
  const open = () => setGuide(true)
  const rows = compare(parseCSV(examples[scenario + '.csv']), payment.payouts)
  return (
    <>
      <header>
        <div className="wrap top">
          <Brand />
          <span className="mode">
            {review ? <MonitorCheck /> : <CirclePlay />}
            {review ? 'Local agent' : 'Recorded example'}
          </span>
          <div className="right">
            {review ? (
              <button
                type="button"
                className="text"
                onClick={() => {
                  setReview(false)
                  change('approved')
                }}
              >
                <ArrowLeft /> Recorded example
              </button>
            ) : local ? (
              <button type="button" className="primary" onClick={start}>
                Start local review
                <ArrowRight />
              </button>
            ) : (
              <button type="button" className="primary" onClick={open}>
                How to run live
                <ArrowRight />
              </button>
            )}
            <button
              type="button"
              className="icon book"
              aria-label="Review guide"
              title="Review guide"
              onClick={open}
            >
              <BookOpen />
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        {review ? (
          <Local guide={open} />
        ) : (
          <>
            <div className="eyebrow">
              PAYMENT REVIEW <span>/</span> CO-0001
            </div>
            <h1>
              The payment succeeded. <span>Did the right people get paid?</span>
            </h1>
            <Statement p={payment} rows={rows} scenario={scenario} change={change} />
          </>
        )}
        <Privacy open={open} />
      </main>
      {guide && (
        <Drawer title="Review guide" close={() => setGuide(false)}>
          <Guide start={local && !review ? start : undefined} />
        </Drawer>
      )}
    </>
  )
}
const root = document.getElementById('root')
if (root) createRoot(root).render(<App />)
