import archive from '../fixtures/A.json' with { type: 'json' }
import type { Payment } from '../core/index.ts'

export type Saved = {
  id: string
  time: number
  practice?: boolean
  binding?: string
  hash?: string
  count?: number
}
export const label = (id: string) => 'CO-' + id.slice(0, 8).toUpperCase()
export const ledgerWarning =
  'Local history is unavailable. Enable IndexedDB and reopen this review before completing it.'
function open(practice: boolean): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const q = indexedDB.open(practice ? 'closeout-practice-v1' : 'closeout-mainnet-v1', 1)
    q.onupgradeneeded = () => {
      q.result.createObjectStore('reviews', { keyPath: 'id' })
      q.result.createObjectStore('events')
    }
    q.onblocked = q.onerror = () => reject(Error(ledgerWarning))
    q.onsuccess = () => {
      q.result.onversionchange = () => q.result.close()
      resolve(q.result)
    }
  })
}

async function transaction<T>(
  run: (tx: IDBTransaction, done: (value: T) => void) => void,
  practice = false,
): Promise<T> {
  const db = await open(practice)
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(['reviews', 'events'], 'readwrite', { durability: 'strict' })
      let value: T
      tx.oncomplete = () => resolve(value)
      tx.onabort = () => reject(Error(ledgerWarning))
      try {
        run(tx, (v) => {
          value = v
        })
      } catch {
        tx.abort()
      }
    })
  } finally {
    db.close()
  }
}

const readHistory = (practice: boolean) =>
  transaction<Saved[]>((tx, done) => {
    const store = tx.objectStore('reviews')
    const query = store.getAll()
    query.onsuccess = () => done(query.result.sort((a: Saved, b: Saved) => b.time - a.time))
    // Probe durable writes even for an empty database.
    tx.objectStore('events').delete('probe')
  }, practice)
export async function historyList() {
  return [...(await readHistory(false)), ...(await readHistory(true))]
}
export function bindProposal(id: string, binding: string, practice = false) {
  return transaction<Saved>((tx, done) => {
    const saved = { id, binding, practice, time: Date.now() }
    tx.objectStore('reviews').add(saved)
    done(saved)
  }, practice)
}

export type ClaimResult = 'claimed' | 'held' | 'changed' | 'already' | 'clear'
export function inspect(
  id: string,
  binding: string | undefined,
  payment: Payment,
  commit = false,
  expires = Infinity,
) {
  const practice = payment.hash === archive.txData.hash
  return transaction<ClaimResult>((tx, done) => {
    const reviews = tx.objectStore('reviews')
    const events = tx.objectStore('events')
    const previous = reviews.get(id)
    previous.onsuccess = () => {
      const record: Saved | undefined = previous.result
      if (record?.hash) {
        done(record.hash === payment.hash ? 'already' : 'held')
        return
      }
      if (record?.binding !== binding || (binding && binding !== payment.binding)) {
        done('changed')
        return
      }
      // A review claims the entire payout. Even a conflicting receipt with every
      // log index shifted must not let the same transaction be counted twice.
      // This prefix lookup also covers claims written by earlier app versions.
      const claimed = events.getKey(
        IDBKeyRange.bound([56, payment.hash, 0], [56, payment.hash, Number.MAX_SAFE_INTEGER]),
      )
      claimed.onsuccess = () => {
        if (claimed.result !== undefined) {
          done('held')
          return
        }
        if (!commit) {
          done('clear')
          return
        }
        if (Date.now() >= expires) {
          tx.abort()
          return
        }
        for (const payout of payment.payouts) events.add(id, [56, payment.hash, payout.logIndex])
        reviews.put({
          id,
          practice,
          time: Date.now(),
          binding,
          hash: payment.hash,
          count: payment.payouts.length,
        })
        done('claimed')
      }
    }
  }, practice)
}

export function forgetHistory(practice = false) {
  return transaction<void>((tx, done) => {
    tx.objectStore('reviews').clear()
    tx.objectStore('events').clear()
    done()
  }, practice)
}
