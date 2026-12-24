import { useMemo, useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, FileUp, RotateCcw, ShieldCheck, X } from 'lucide-react'
import { compare, parseCSV, proposal, ReviewError, LIMIT, type Approved, type Row } from '../core/index.ts'
import { ApprovalPreview } from './ApprovalPreview.tsx'
import archive from '../fixtures/A.json'
import { request } from './api.ts'
import {
  inspect,
  label,
  historyList,
  bindProposal,
  ledgerWarning,
  forgetHistory,
  type Saved,
} from './ledger.ts'
import { Drawer, examples, money, short } from './common.tsx'
import { Recipients, Statement, Verdict } from './Statement.tsx'

type Result = Awaited<ReturnType<typeof request>> & {
  rows: Row[]
  hold?: string
  expires: number
  bound?: string
}
type Pre = { rows: Row[]; binding: string }
const randomId = () => String(crypto.randomUUID())
const sample = archive.txData
const practiceBinding = proposal(examples['proposal.json'], sample.from).binding
const storageFailure = () => new ReviewError('Unconfirmed', ledgerWarning)
const denyReuse =
  'These outgoing transfers already belong to another completed review. Reopen the original in local history.'
function FileField({
  name,
  type,
  change,
  value,
  fail,
  approvals,
}: {
  name: string
  type: 'csv' | 'json'
  change: (text: string) => void
  value: string
  fail: (msg: string) => void
  approvals?: Approved[]
}) {
  const seq = useRef(0)
  const editor = useRef<HTMLTextAreaElement>(null)
  const [editing, setEditing] = useState(false)
  const preview = approvals && !editing
  useEffect(
    () => () => {
      seq.current++
    },
    [],
  )
  return (
    <div className="field">
      <div className="split">
        {preview ? <span className="approval-label">{name}</span> : <label htmlFor={type}>{name}</label>}
        <div className="approval-controls">
          {approvals && (
            <button
              type="button"
              className="text"
              onClick={() => {
                setEditing(!editing)
                if (!editing) requestAnimationFrame(() => editor.current?.focus())
              }}
            >
              {editing ? 'Preview' : 'Edit CSV'}
            </button>
          )}
          <label className="upload">
            <FileUp /> Choose file
            <input
              aria-label={'Choose ' + type + ' file'}
              type="file"
              accept={'.' + type}
              onChange={async (e) => {
                const file = e.currentTarget.files?.[0]
                e.currentTarget.value = ''
                if (!file) return
                const s = ++seq.current
                change('')
                if (file.size > LIMIT) return fail('Use a UTF-8 file up to 128 KiB.')
                try {
                  const raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
                    await file.arrayBuffer(),
                  )
                  if (seq.current === s) {
                    setEditing(false)
                    change(raw)
                  }
                } catch {
                  if (seq.current === s) fail('Cannot read this file. Use UTF-8 text.')
                }
              }}
            />
          </label>
        </div>
      </div>
      {preview && <ApprovalPreview rows={approvals} />}
      <textarea
        id={type}
        ref={editor}
        hidden={preview}
        spellCheck={false}
        autoComplete="off"
        rows={type === 'csv' ? 5 : 4}
        value={value}
        onChange={(e) => {
          seq.current++
          setEditing(true)
          change(e.target.value)
        }}
        placeholder={type === 'csv' ? 'reference,recipient,amount' : 'Paste the unsigned envelope here'}
      />
    </div>
  )
}

function ListSummary({ rows }: { rows?: Approved[] }) {
  return rows ? (
    <p className="list-summary" aria-live="polite">
      <span>
        {rows.length} {rows.length === 1 ? 'recipient' : 'recipients'}
      </span>
      <strong>{money(rows.reduce((total, row) => total + row.amount, 0n))} USDT</strong>
    </p>
  ) : (
    <p className="muted">
      UTF-8 · 500 recipients max · 128 KiB per file. Use each wallet and reference once.
    </p>
  )
}
export function Local({
  guide,
  drawer,
  setDrawer,
  setBusy,
}: {
  guide: () => void
  drawer: boolean
  setDrawer: (open: boolean) => void
  setBusy: (busy: boolean) => void
}) {
  const [id, setId] = useState(randomId)
  const [history, setHistory] = useState<Saved[]>([])
  const [storeOK, setStore] = useState<boolean>()
  const [view, setView] = useState<'after' | 'before'>('after')
  const pre = view === 'before'
  const [saved, setSaved] = useState<Saved>()
  const [bound, setBound] = useState<Saved>()
  const [hash, setHash] = useState('')
  const [csv, setCSV] = useState('')
  const [listVersion, setListVersion] = useState(0)
  const approvals = useMemo(() => {
    if (!csv) return
    try {
      return parseCSV(csv)
    } catch {
      // Keep invalid input editable. The review action reports the exact row and reason.
      return
    }
  }, [csv])
  const [payer, setPayer] = useState('')
  const [json, setJSON] = useState('')
  const [progress, setProgress] = useState('')
  const [elapsed, setElapsed] = useState(0)
  const [error, setError] = useState<ReviewError>()
  const [compared, setCompared] = useState<Pre>()
  const [result, setResult] = useState<Result>()
  const [saving, setSaving] = useState(false)
  const controller = useRef<AbortController | undefined>(undefined)
  const inFlight = !!progress
  const responseArea = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (result || saved) window.scrollTo(0, 0)
    else if (error || compared || inFlight) responseArea.current?.scrollIntoView({ block: 'nearest' })
  }, [result, saved, error, compared, inFlight])
  const refreshed = useCallback(async () => {
    try {
      setHistory(await historyList())
      setStore(true)
    } catch {
      setStore(false)
    }
  }, [])
  useEffect(() => {
    setBusy(inFlight || saving)
  }, [inFlight, saving, setBusy])
  useEffect(() => {
    if (drawer) void refreshed()
  }, [drawer, refreshed])
  useEffect(() => {
    void refreshed()
    const refresh = () => {
      void refreshed()
    }
    window.addEventListener('focus', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      controller.current?.abort()
    }
  }, [refreshed])
  useEffect(() => {
    if (!progress) return
    const t = setInterval(() => setElapsed((e) => e + 1), 1000)
    return () => clearInterval(t)
  }, [progress])
  useEffect(() => {
    if (!result) return
    const timer = setTimeout(
      () => {
        setResult(undefined)
        setError(
          new ReviewError(
            'Unconfirmed',
            'The previous read expired. Check again through Nym before completing.',
          ),
        )
      },
      Math.max(0, result.expires - Date.now()),
    )
    return () => clearTimeout(timer)
  }, [result])
  function clear() {
    controller.current?.abort()
    setProgress('')
    setError(undefined)
    setResult(undefined)
    setCompared(undefined)
    setSaved(undefined)
  }
  function reset(mode: 'before' | 'after' = 'after', record?: Saved) {
    clear()
    setView(mode)
    setId(record?.id ?? randomId())
    setCSV('')
    setListVersion((n) => n + 1)
    setHash('')
    setPayer('')
    setJSON('')
    setBound(record?.binding && !record.hash ? record : undefined)
    if (record?.hash) setSaved(record)
    setDrawer(false)
  }
  function fileFail(msg: string) {
    setError(new ReviewError('Hold for review', msg))
  }
  function fill() {
    clear()
    setCSV(examples['approved.csv'])
    setListVersion((n) => n + 1)
    if (pre) {
      setPayer(sample.from)
      setJSON(examples['proposal.json'])
    } else setHash(sample.hash)
  }
  function cancel() {
    clear()
    setError(
      new ReviewError('Unconfirmed', 'Check canceled. No result was accepted and no direct retry was made.'),
    )
  }
  async function run() {
    clear()
    const ctrl = new AbortController()
    controller.current = ctrl
    try {
      const approved = parseCSV(csv)
      if (pre) {
        const call = proposal(json, payer)
        setCompared({ rows: compare(approved, call.payouts), binding: call.binding })
        return
      }
      if (!/^0x[a-fA-F0-9]{64}$/.test(hash))
        throw new ReviewError(
          'Unconfirmed',
          'Use the full transaction hash beginning with 0x and 64 hex digits.',
        )
      setElapsed(0)
      setProgress('Connecting to Nym')
      const response = await request(hash.toLowerCase(), ctrl.signal, (name) => {
        if (!ctrl.signal.aborted) setProgress(name)
      })
      if (ctrl.signal.aborted) return
      setProgress('Comparing locally')
      const { payment } = response
      const rows = compare(approved, payment.payouts)
      const state = await inspect(id, bound?.binding, payment).catch(() => {
        throw storageFailure()
      })
      if (ctrl.signal.aborted) return
      const hold =
        state === 'held' || state === 'already'
          ? denyReuse
          : state === 'changed'
            ? 'This payment differs from the saved proposal or its local record changed. Recheck the original proposal.'
            : rows.some((r) => r.outcome !== 'match')
              ? 'The paid wallets or amounts differ from the approval list. Inspect the flagged rows.'
              : undefined
      const expires = Math.min(
        response.route.completedAt + 180000,
        Number(response.evidence.finalizedHead.timestamp) * 1000 + 180000,
      )
      if (!Number.isFinite(expires) || expires <= Date.now())
        throw new ReviewError('Unconfirmed', 'The finalized head is stale. Run a fresh check.')
      setResult({ ...response, rows, hold, expires, bound: bound?.binding })
    } catch (e) {
      if (!ctrl.signal.aborted)
        setError(
          e instanceof ReviewError
            ? e
            : new ReviewError('Unconfirmed', 'The check was interrupted. No direct retry was made.'),
        )
    } finally {
      if (!ctrl.signal.aborted) setProgress('')
    }
  }
  async function save() {
    setSaving(true)
    try {
      if (compared && !compared.rows.some((r) => r.outcome !== 'match')) {
        const record = await bindProposal(id, compared.binding, compared.binding === practiceBinding)
        clear()
        setBound(record)
        setView('after')
        setJSON('')
        setPayer('')
      } else if (result && !result.hold) {
        const outcome = await inspect(id, result.bound, result.payment, true, result.expires)
        if (outcome !== 'claimed') {
          setResult({
            ...result,
            hold: outcome === 'changed' ? 'The saved proposal changed. Review it again.' : denyReuse,
          })
          return
        }
        const record = (await historyList()).find((r) => r.id === id)
        if (!record) throw storageFailure()
        reset('after', record)
      }
      await refreshed()
    } catch {
      clear()
      setError(storageFailure())
      await refreshed()
    } finally {
      setSaving(false)
    }
  }
  const mismatches = compared?.rows.some((r) => r.outcome !== 'match')
  const practice = hash.toLowerCase() === sample.hash
  const fail = error && (
    <Verdict
      tone={error.status === 'Hold for review' ? 'hold' : 'pending'}
      title={error.status}
      description={error.message}
    />
  )
  return (
    <>
      <div className="split review-title">
        <div>
          <div className="eyebrow">
            LOCAL REVIEW <span>/</span> {label(id)}
          </div>
          <h1>{saved ? 'Saved review' : pre ? 'Check a proposal' : 'Review a payment'}</h1>
        </div>
      </div>
      {storeOK === false && (
        <p role="alert" className="warning">
          {ledgerWarning}
        </p>
      )}
      {saved ? (
        <section className="panel form">
          <Verdict
            title="Finalized and reconciled"
            description={
              'Saved result · ' +
              new Date(saved.time).toLocaleString() +
              ' · ' +
              saved.count +
              ' transfers counted.'
            }
          />
          <p>This is a historical decision. No live check is running.</p>
          <code>{saved.hash}</code>
          <p>
            Proposal {saved.binding ? 'matched' : 'unverified'}
            {saved.hash === sample.hash ? ' · Public example A' : ''}
          </p>
          <button type="button" className="primary" onClick={() => reset()}>
            New review <ArrowRight />
          </button>
        </section>
      ) : result ? (
        <>
          <div className="review-actions">
            <button type="button" disabled={saving} onClick={clear}>
              <ArrowLeft />
              Edit inputs
            </button>
            {!result.hold && (
              <button type="button" className="primary" disabled={saving || !storeOK} onClick={save}>
                {saving ? 'Saving…' : 'Complete review'} <CheckIcon />
              </button>
            )}
          </div>
          <Statement
            p={result.payment}
            rows={result.rows}
            live={result}
            decision={
              <Verdict
                tone={result.hold ? 'hold' : 'good'}
                title={result.hold ? 'Hold for review' : 'Finalized and reconciled'}
                description={
                  <>
                    {result.hold ?? 'Matches your list. Complete this review to count the transfers.'}
                    <br />
                    Proposal{' '}
                    {result.bound
                      ? result.bound === result.payment.binding
                        ? 'matched'
                        : 'differs'
                      : 'unverified'}{' '}
                    · {practice ? 'Public example A · ' : ''}Nym read{' '}
                    {(result.route.elapsedMs / 1000).toFixed(1)}s
                  </>
                }
              />
            }
          />
        </>
      ) : (
        <div className="workspace">
          <section className="panel form">
            <fieldset disabled={inFlight || saving}>
              {bound ? (
                <div className="split">
                  <strong>Proposal linked · {label(id)}</strong>
                  <button type="button" className="text" onClick={() => reset()}>
                    New review
                  </button>
                </div>
              ) : (
                <div className="switch">
                  {(['after', 'before'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={view === mode}
                      onClick={() => {
                        clear()
                        setView(mode)
                      }}
                    >
                      {mode === 'after' ? 'After execution' : 'Before signing'}
                    </button>
                  ))}
                </div>
              )}
              <div className="split">
                <p>Use your own approval record.</p>
                <button type="button" className="text" onClick={fill}>
                  Load example A
                </button>
              </div>
              {pre ? (
                <>
                  <label htmlFor="payer">Expected payer</label>
                  <textarea
                    className="identifier"
                    id="payer"
                    rows={1}
                    autoCapitalize="off"
                    value={payer}
                    onChange={(e) => {
                      clear()
                      setPayer(e.target.value)
                    }}
                    placeholder="0x…"
                    spellCheck={false}
                    autoComplete="off"
                  />
                  <FileField
                    type="json"
                    name="Unsigned proposal"
                    value={json}
                    fail={fileFail}
                    change={(v) => {
                      clear()
                      setJSON(v)
                    }}
                  />
                </>
              ) : (
                <>
                  <label htmlFor="hash">Public transaction hash</label>
                  <textarea
                    className="identifier"
                    id="hash"
                    rows={1}
                    autoCapitalize="off"
                    value={hash}
                    onChange={(e) => {
                      clear()
                      setHash(e.target.value)
                    }}
                    placeholder="0x…"
                    spellCheck={false}
                    autoComplete="off"
                  />
                </>
              )}
              <FileField
                key={listVersion}
                type="csv"
                approvals={approvals}
                name="Approved list · CSV"
                value={csv}
                fail={fileFail}
                change={(v) => {
                  clear()
                  setCSV(v)
                }}
              />
              {(pre ? json === examples['proposal.json'] : practice) && (
                <p className="practice">Example A uses a separate practice history.</p>
              )}
              <ListSummary rows={approvals} />
              {!inFlight && !compared && (
                <button type="button" className="primary" onClick={run}>
                  {pre ? 'Compare locally' : error ? 'Retry through Nym' : 'Verify through Nym'}{' '}
                  <ArrowRight />
                </button>
              )}
            </fieldset>
            <div className="response" ref={responseArea}>
              {inFlight && (
                <div className="progress">
                  <span role="status">{progress}</span> {elapsed}s{' '}
                  <button type="button" onClick={cancel}>
                    <X /> Cancel
                  </button>
                </div>
              )}
              {fail}
              {compared && (
                <>
                  <Verdict
                    title={mismatches ? 'Hold for review' : 'Matches proposal'}
                    tone={mismatches ? 'hold' : 'good'}
                    description={
                      mismatches
                        ? 'Inspect the unmatched entries below.'
                        : 'All addresses and quantities agree. This does not certify signing safety.'
                    }
                  />
                  {!mismatches && (
                    <button type="button" className="primary" disabled={saving || !storeOK} onClick={save}>
                      Save for payment review <ArrowRight />
                    </button>
                  )}
                </>
              )}
            </div>
          </section>
          <aside className="side">
            <section className="panel notes">
              <h2>{pre ? 'Offline comparison' : 'What leaves this device?'}</h2>
              <p>
                {pre
                  ? 'The file and unsigned transaction stay in this tab. Save a local fingerprint to check the executed call later. Gas terms may change.'
                  : 'Your list stays in this browser. The local agent looks up the public hash through Nym. Setup can take over 20 seconds.'}
              </p>
              <p>
                {pre
                  ? 'No wallet connection or signing is available.'
                  : bound
                    ? 'This review requires a match to your saved proposal.'
                    : 'To check against a saved proposal, open it in Local history.'}
              </p>
              <button className="text" type="button" onClick={guide}>
                Examples &amp; privacy <ArrowRight />
              </button>
            </section>
            <p>Local history protects this browser profile only. Private windows can lose it when closed.</p>
            <p>
              Only Disperse payouts in USDT on BNB Smart Chain are supported. If evidence is missing, check
              again before making another payment.
            </p>
          </aside>
        </div>
      )}
      {compared && <Recipients rows={compared.rows} pre />}
      {drawer && (
        <Drawer title="Local history" close={() => setDrawer(false)}>
          <p>
            Saved in this browser profile on this device until cleared or evicted. Private windows may forget
            records. Another browser or device cannot prevent reuse. Raw files are never stored.
          </p>
          <button type="button" onClick={() => reset()}>
            New review <ArrowRight />
          </button>
          {!history.length && <p>No saved reviews.</p>}
          {[false, true].map(
            (example) =>
              history.some((r) => !!r.practice === example) && (
                <section key={String(example)}>
                  <h3>{example ? 'Practice · Example A' : 'Payment reviews'}</h3>
                  {history
                    .filter((r) => !!r.practice === example)
                    .map((item) => (
                      <button
                        type="button"
                        className="record"
                        key={item.id}
                        onClick={() => reset('after', item)}
                      >
                        <span>
                          {label(item.id)} · {item.hash ? short(item.hash) : 'Saved proposal'}
                          <br />
                          {new Date(item.time).toLocaleString()}
                        </span>
                        <ArrowRight />
                      </button>
                    ))}
                  <button
                    type="button"
                    className="danger"
                    onClick={async () => {
                      if (
                        window.confirm(
                          'Delete ' +
                            (example ? 'practice' : 'payment') +
                            ' history from this browser? This removes its proposal bindings and local reuse protection.',
                        )
                      ) {
                        try {
                          await forgetHistory(example)
                          reset()
                          await refreshed()
                        } catch {
                          setStore(false)
                        }
                      }
                    }}
                  >
                    <RotateCcw /> Delete {example ? 'practice' : 'payment'} history
                  </button>
                </section>
              ),
          )}
        </Drawer>
      )}
    </>
  )
}
function CheckIcon() {
  return <ShieldCheck />
}
