import { ArrowLeft, ArrowRight, FileUp, Trash2, ShieldCheck, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { type Approved, compare, LIMIT, parseCSV, proposal, ReviewError, type Row } from '../core/index.ts'
import { wallet } from '../core/common.ts'
import archive from '../fixtures/A.json'
import { ApprovalPreview } from './ApprovalPreview.tsx'
import { request } from './api.ts'
import { CopyValue, Drawer, examples, money, short } from './common.tsx'
import {
  bindProposal,
  forgetHistory,
  historyList,
  inspect,
  label,
  ledgerWarning,
  type Saved,
} from './ledger.ts'
import { Recipients, Statement, Verdict } from './Statement.tsx'
import { Selection } from './Selection.tsx'
import './local.css'

type Result = Awaited<ReturnType<typeof request>> & {
  rows: Row[]
  hold?: string
  expires: number
  bound?: string
}
type Pre = { rows: Row[]; binding: string }
const correction = {
  hash: 'Edit transaction hash',
  payer: 'Edit expected payer',
  json: 'Edit unsigned proposal',
  csv: 'Edit approval list',
}
type InputField = keyof typeof correction
const randomId = () => String(crypto.randomUUID())
const sample = archive.txData
const practiceBinding = proposal(examples['proposal.json'], sample.from).binding
const storageFailure = () => new ReviewError('Unconfirmed', ledgerWarning)
const expiredRead = () =>
  new ReviewError('Unconfirmed', 'The previous read expired. Check again through Nym before completing.')
const denyReuse =
  'These outgoing transfers already belong to another completed review. Reopen the original in local history.'

import { NetworkSeal } from './PayoutNote.tsx'

function RemoveHistory({ example, remove }: { example: boolean; remove: () => Promise<void> }) {
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const action = useRef<HTMLButtonElement>(null)
  const keep = useRef<HTMLButtonElement>(null)
  const group = example ? 'practice' : 'payment'
  const cancel = () => {
    setConfirm(false)
    requestAnimationFrame(() => action.current?.focus())
  }
  if (!confirm)
    return (
      <button
        type="button"
        ref={action}
        className="text danger"
        onClick={() => {
          setConfirm(true)
          requestAnimationFrame(() => keep.current?.focus())
        }}
      >
        <Trash2 />
        Delete {group} history
      </button>
    )
  return (
    <div className="history-confirm">
      <h4>Delete {group} history?</h4>
      <p>
        This removes all {group} reviews and saved proposals in this browser. Closeout will lose its record of
        transfers already counted. This cannot be undone.
      </p>
      <div>
        <button type="button" ref={keep} disabled={busy} onClick={cancel}>
          Keep history
        </button>
        <button
          type="button"
          disabled={busy}
          className="erase"
          onClick={async () => {
            setBusy(true)
            try {
              await remove()
            } finally {
              setBusy(false)
              setConfirm(false)
            }
          }}
        >
          Delete permanently
        </button>
      </div>
    </div>
  )
}

function dateOf(time: number) {
  return new Date(time).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  })
}

function FileField({
  name,
  type,
  change,
  value,
  fail,
  approvals,
  invalid,
}: {
  name: string
  type: 'csv' | 'json'
  change: (text: string) => void
  value: string
  fail: (field: 'csv' | 'json', msg: string) => void
  approvals?: Approved[]
  invalid?: boolean
}) {
  const seq = useRef(0)
  const editor = useRef<HTMLTextAreaElement>(null)
  // Only an explicit switch to the editor should fade it in. Direct typing stays still.
  const [mode, setMode] = useState<'preview' | 'edit' | 'compose'>('preview')
  const preview = approvals && mode === 'preview'
  useEffect(
    () => () => {
      seq.current++
    },
    [],
  )
  return (
    <div className="field intake-file">
      <div className="split">
        {preview ? <span className="approval-label">{name}</span> : <label htmlFor={type}>{name}</label>}
        <div className="approval-controls">
          {approvals && (
            <button
              type="button"
              className="text"
              onClick={() => {
                if (!preview) return setMode('preview')
                // Keep the focus change inside the tap that opens the mobile keyboard.
                flushSync(() => setMode('edit'))
                editor.current?.focus()
              }}
            >
              {preview ? 'Edit CSV' : 'Preview'}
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
                if (file.size > LIMIT) return fail(type, 'Choose a UTF-8 file up to 128 KiB.')
                try {
                  const raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
                    await file.arrayBuffer(),
                  )
                  if (seq.current === s) {
                    setMode('preview')
                    change(raw)
                  }
                } catch {
                  if (seq.current === s) fail(type, 'Cannot read this file. Use UTF-8 text.')
                }
              }}
            />
          </label>
        </div>
      </div>
      {preview && <ApprovalPreview rows={approvals} />}
      <textarea
        id={type}
        className={value ? 'file-source' : 'file-source vacant'}
        ref={editor}
        hidden={preview}
        data-mode={mode}
        aria-invalid={invalid || undefined}
        aria-errormessage={invalid ? 'input-error' : undefined}
        aria-describedby={type === 'csv' && !approvals ? 'csv-hint' : undefined}
        spellCheck={false}
        autoCorrect="off"
        autoCapitalize="off"
        autoComplete="off"
        rows={value ? (type === 'csv' ? 5 : 2) : 1}
        value={value}
        onChange={(e) => {
          seq.current++
          if (mode === 'preview') setMode('compose')
          change(e.target.value)
        }}
        placeholder={type === 'csv' ? 'Paste CSV rows here' : 'Paste unsigned JSON here'}
      />
    </div>
  )
}

function ListSummary({ rows }: { rows?: Approved[] }) {
  if (!rows)
    return (
      <div className="file-hint" id="csv-hint">
        <p>
          CSV header <code>reference,recipient,amount</code>
        </p>
        <p>Use unique references and wallets. Up to 500 recipients per UTF-8 file (128 KiB).</p>
      </div>
    )
  const total = money(rows.reduce((sum, row) => sum + row.amount, 0n))
  return (
    <p className="list-summary" aria-live="polite">
      <span>
        {rows.length} {rows.length === 1 ? 'recipient' : 'recipients'}
      </span>
      <strong data-precise={total.length > 12 || undefined}>
        {total} <span>USDT</span>
      </strong>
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
  const [switched, setSwitched] = useState(false)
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
  const started = useRef(0)
  const [error, setError] = useState<ReviewError>()
  const [editField, setEditField] = useState<InputField>()
  const [compared, setCompared] = useState<Pre>()
  const [result, setResult] = useState<Result>()
  const [saving, setSaving] = useState(false)
  const controller = useRef<AbortController | undefined>(undefined)
  const inFlight = !!progress
  const responseArea = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (bound) window.scrollTo(0, 0)
  }, [bound])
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
    if (!inFlight) return
    const t = setInterval(() => setElapsed(Math.floor((performance.now() - started.current) / 1000)), 250)
    return () => clearInterval(t)
  }, [inFlight])
  useEffect(() => {
    if (!result) return
    if (storeOK === false) {
      setResult(undefined)
      setError(storageFailure())
      return
    }
    const expire = () => {
      setResult(undefined)
      setError(expiredRead())
    }
    // Timers in a sleeping device or a suspended tab can fire late.
    const recheck = () => {
      if (Date.now() >= result.expires) expire()
    }
    const timer = setTimeout(expire, Math.max(0, result.expires - Date.now()))
    window.addEventListener('focus', recheck)
    window.addEventListener('pageshow', recheck)
    document.addEventListener('visibilitychange', recheck)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('focus', recheck)
      window.removeEventListener('pageshow', recheck)
      document.removeEventListener('visibilitychange', recheck)
    }
  }, [result, storeOK])
  function clear() {
    controller.current?.abort()
    setProgress('')
    setError(undefined)
    setEditField(undefined)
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
  function fileFail(field: 'json' | 'csv', msg: string) {
    setEditField(field)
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
    // Keep the correction tied to the failing input, even when several are blank.
    let field: InputField | undefined = pre ? 'payer' : 'hash'
    try {
      if (pre) {
        wallet(payer, 'Expected payer')
        field = 'json'
        if (!json.trim())
          throw new ReviewError('Hold for review', 'Paste the unsigned proposal or choose its JSON file.')
      } else if (!/^0x[a-fA-F0-9]{64}$/.test(hash))
        throw new ReviewError(
          'Unconfirmed',
          'Use the full transaction hash beginning with 0x and 64 hex digits.',
        )
      const call = pre ? proposal(json, payer) : undefined
      field = 'csv'
      if (!csv.trim())
        throw new ReviewError('Hold for review', 'Paste the approved list or choose its CSV file.')
      const approved = parseCSV(csv)
      if (call) {
        setCompared({ rows: compare(approved, call.payouts), binding: call.binding })
        return
      }
      field = undefined
      started.current = performance.now()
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
      if (!ctrl.signal.aborted) {
        setEditField(field)
        setError(
          e instanceof ReviewError
            ? e
            : new ReviewError('Unconfirmed', 'The check was interrupted. No direct retry was made.'),
        )
      }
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
        // A hash entered before switching to the proposal may be unrelated.
        setHash('')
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
      setError(result && Date.now() >= result.expires ? expiredRead() : storageFailure())
      await refreshed()
    } finally {
      setSaving(false)
    }
  }
  const mismatches = compared?.rows.some((r) => r.outcome !== 'match')
  const practice = hash.toLowerCase() === sample.hash
  const submitLabel = pre ? 'Compare locally' : error ? 'Retry through Nym' : 'Verify through Nym'
  const submit = (
    <button type="button" className="primary" disabled={saving} onClick={run}>
      {submitLabel} <ArrowRight />
    </button>
  )
  function editInvalid(field: InputField) {
    const target = document.getElementById(field)
    if (!(target instanceof HTMLTextAreaElement)) return
    target.focus()
    const row = field === 'csv' ? Number(error?.message.match(/Row (\d+)/)?.[1]) : 0
    if (row > 0) {
      const lines = target.value.split('\n')
      const start = lines.slice(0, row - 1).reduce((n, line) => n + line.length + 1, 0)
      target.setSelectionRange(start, start + (lines[row - 1]?.length ?? 0))
    } else target.select()
    target.scrollIntoView({ block: 'center' })
  }
  const fail = error && (
    <Verdict
      tone={error.status === 'Hold for review' ? 'hold' : 'pending'}
      title={error.status}
      description={<span id="input-error">{error.message}</span>}
    />
  )
  return (
    <>
      <div className="split review-title intake-title">
        <div>
          <div className="eyebrow">
            Local review <span aria-hidden="true"></span> {label(id)}
          </div>
          <h1>{saved ? 'Saved review' : pre ? 'Check a proposal' : 'Review a payment'}</h1>
        </div>
        <div className="network-line">
          <span>
            BNB Smart Chain<small>USDT via Disperse</small>
          </span>
          <NetworkSeal />
        </div>
      </div>
      {storeOK === false && (
        <p role="alert" className="warning">
          {ledgerWarning}
        </p>
      )}
      {saved ? (
        <section className="intake-saved">
          <div>
            <Verdict
              title="Finalized and reconciled"
              description="This decision is saved in this browser. No live check is running."
            />
          </div>
          <dl className="receipt-details" key={saved.id}>
            <div>
              <dt>Saved result</dt>
              <dd>
                <time dateTime={new Date(saved.time).toISOString()}>{dateOf(saved.time)}</time>
              </dd>
            </div>
            <div>
              <dt>Transfers counted</dt>
              <dd>
                {saved.count}
                {saved.hash === sample.hash ? ' · Public example A' : ''}
              </dd>
            </div>
            <div>
              <dt>Proposal</dt>
              <dd>{saved.binding ? 'Matched' : 'Unverified'}</dd>
            </div>
            <div className="receipt-hash">
              <dt>Public transaction hash</dt>
              <dd>
                <code>{saved.hash}</code>
                {saved.hash && <CopyValue value={saved.hash} name="transaction hash" />}
              </dd>
            </div>
          </dl>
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
            {result.hold === denyReuse && (
              <button type="button" onClick={() => setDrawer(true)}>
                View history <ArrowRight />
              </button>
            )}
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
        <div className="workspace intake" data-switched={switched || undefined}>
          <section className="form">
            <fieldset disabled={inFlight || saving}>
              <div className="intake-mode">
                {bound ? (
                  <div className="split intake-bound">
                    <strong>
                      Proposal linked<span> · {label(id)}</span>
                    </strong>
                    <button type="button" className="text" onClick={() => reset()}>
                      New review
                    </button>
                  </div>
                ) : (
                  <fieldset className="switch" aria-label="Review stage">
                    {(['after', 'before'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        aria-pressed={view === mode}
                        onClick={() => {
                          if (mode !== view) setSwitched(true)
                          clear()
                          setView(mode)
                        }}
                      >
                        {mode === 'after' ? 'After execution' : 'Before signing'}
                      </button>
                    ))}
                    <Selection index={pre ? 1 : 0} />
                  </fieldset>
                )}
                <button type="button" className="text" onClick={fill}>
                  Load example A
                </button>
                <label key={view} htmlFor={pre ? 'payer' : 'hash'}>
                  {pre ? 'Expected payer' : 'Public transaction hash'}
                </label>
              </div>
              {pre ? (
                <>
                  <textarea
                    className="identifier"
                    key="payer"
                    id="payer"
                    aria-invalid={editField === 'payer' || undefined}
                    aria-errormessage={editField === 'payer' ? 'input-error' : undefined}
                    rows={1}
                    autoCapitalize="off"
                    autoCorrect="off"
                    value={payer}
                    onChange={(e) => {
                      clear()
                      setPayer(e.target.value)
                    }}
                    placeholder="0x…  Payer wallet address"
                    spellCheck={false}
                    autoComplete="off"
                  />
                  <FileField
                    key={'proposal-' + listVersion}
                    type="json"
                    invalid={editField === 'json'}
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
                  {bound && (
                    <p className="proposal-hint" id="proposal-hint">
                      {bound.practice
                        ? 'Use the public hash from example A to check this practice proposal.'
                        : csv
                          ? 'After payment, paste the transaction hash to check it against this proposal.'
                          : 'Paste the transaction hash and reattach the approved CSV. Only the proposal fingerprint was saved.'}
                    </p>
                  )}
                  <textarea
                    className="identifier"
                    key="hash"
                    id="hash"
                    aria-describedby={bound ? 'proposal-hint' : undefined}
                    aria-invalid={editField === 'hash' || undefined}
                    aria-errormessage={editField === 'hash' ? 'input-error' : undefined}
                    rows={1}
                    autoCapitalize="off"
                    autoCorrect="off"
                    value={hash}
                    onChange={(e) => {
                      clear()
                      setHash(e.target.value)
                    }}
                    placeholder="0x…  Paste the transaction hash"
                    spellCheck={false}
                    autoComplete="off"
                  />
                </>
              )}
              <FileField
                key={listVersion}
                type="csv"
                approvals={approvals}
                invalid={editField === 'csv'}
                name="Approved list · CSV"
                value={csv}
                fail={fileFail}
                change={(v) => {
                  clear()
                  setCSV(v)
                }}
              />
              <ListSummary rows={approvals} />
              {!error && !inFlight && !compared && (
                <div className="intake-submit">
                  <p className="practice">
                    <span>USDT via Disperse on BNB Smart Chain. </span>
                    {pre
                      ? json === examples['proposal.json']
                        ? 'Example A uses a separate practice history.'
                        : 'Both files stay in this tab.'
                      : practice
                        ? 'Example A runs a live check. Practice history stays separate.'
                        : 'Only the public hash goes to the local agent.'}
                  </p>
                  {submit}
                </div>
              )}
            </fieldset>
            <div className="response" ref={responseArea} data-compared={compared ? true : undefined}>
              {inFlight && (
                <div className="progress">
                  <span role="status">
                    <b key={progress}>{progress}</b>
                  </span>
                  <time dateTime={`PT${elapsed}S`}>{elapsed}s</time>
                  <button type="button" onClick={cancel}>
                    <X /> Cancel
                  </button>
                </div>
              )}
              {fail}
              {error && !editField && submit}
              {editField && (
                <button type="button" className="text correct-input" onClick={() => editInvalid(editField)}>
                  {correction[editField]} <ArrowRight />
                </button>
              )}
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
          {compared && <Recipients rows={compared.rows} pre />}
          <aside className="side">
            <section className="notes" key={view}>
              <h2>{pre ? 'Proposal check' : 'Privacy during review'}</h2>
              <p>
                {pre
                  ? 'The approval list and unsigned transaction stay in this tab. Closeout never connects to a wallet or signs a transaction.'
                  : 'Your approval list stays in this tab. The agent checks the transaction through Nym. Connecting can take over 20 seconds.'}
              </p>
              <p>
                {pre
                  ? 'Save the proposal fingerprint to check the executed call later. Gas terms may change.'
                  : bound
                    ? 'Closeout checks both the saved proposal and the approved list.'
                    : 'To check a saved proposal, open it in Local history.'}
              </p>
            </section>
            <div className="intake-scope">
              <h3>Review limits</h3>
              <p>
                Missing evidence does not mean payment failed. Recheck the transaction and avoid paying twice.
              </p>
              <p>History protects only this browser profile. Private windows can lose it when closed.</p>
              <button className="text" type="button" onClick={guide}>
                Examples &amp; privacy <ArrowRight />
              </button>
            </div>
          </aside>
        </div>
      )}
      {drawer && (
        <Drawer title="Local history" close={() => setDrawer(false)}>
          <div className="review-history">
            {storeOK === false ? (
              <p role="alert">{ledgerWarning}</p>
            ) : (
              !history.length && (
                <div className="no-history">
                  <h3>No saved reviews</h3>
                  <p>Save a proposal before signing or complete a payment review to find it here.</p>
                </div>
              )
            )}
            <button type="button" className="primary" onClick={() => reset()}>
              New review <ArrowRight />
            </button>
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
                          <span className="history-entry">
                            <strong>{label(item.id)}</strong>
                            <span>{item.hash ? short(item.hash) : 'Saved proposal'}</span>
                            <time dateTime={new Date(item.time).toISOString()}>{dateOf(item.time)}</time>
                          </span>
                          <ArrowRight />
                        </button>
                      ))}
                    <RemoveHistory
                      example={example}
                      remove={async () => {
                        try {
                          await forgetHistory(example)
                          reset()
                          await refreshed()
                        } catch {
                          setStore(false)
                        }
                      }}
                    />
                  </section>
                ),
            )}
            <div className="history-terms">
              <h4>Stored in this browser</h4>
              <p>
                Raw files stay out of history. Only this browser profile can flag transfers you’ve already
                counted. Clearing or losing its data removes that protection.
              </p>
              <p>Private windows can lose saved reviews when closed.</p>
            </div>
          </div>
        </Drawer>
      )}
    </>
  )
}
function CheckIcon() {
  return <ShieldCheck />
}
