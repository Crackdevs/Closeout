import { replayRoute } from './replay.ts'
import { expect, test, type Page } from '@playwright/test'
import recorded from '../fixtures/A.nym.json' with { type: 'json' }

// Local UI tests only. No browser request reaches the verification worker.
// Mutations to this copy are deliberately inconsistent with the real receipt.
function replay() {
  const evidence = structuredClone(recorded)
  evidence.finalizedHead.timestamp = '0x' + Math.floor(Date.now() / 1000).toString(16)
  return {
    evidence,
    route: replayRoute(),
  }
}
const line = (value: unknown) => JSON.stringify(value) + '\n'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const start = async (page: Page, response: () => string) => {
  await page.route('**/verify', (route) =>
    route.fulfill({ contentType: 'application/x-ndjson', body: response() }),
  )
  await page.goto('/')
  await button(page, 'Start local review').click()
  await button(page, 'Load example A').click()
}

test('a previously claimed payout stays held if every event index changes', async ({ page }) => {
  let shift = false
  await start(page, () => {
    const data = replay()
    if (shift) {
      for (const log of data.evidence.receipt.logs)
        log.logIndex = '0x' + (Number(log.logIndex) + 10).toString(16)
    }
    return line(data)
  })
  await button(page, 'Verify through Nym').click()
  await button(page, 'Complete review').click()
  await button(page, 'New review').click()
  shift = true
  await button(page, 'Load example A').click()
  await button(page, 'Verify through Nym').click()
  await expect(page.getByRole('status')).toContainText('already belong')
  await expect(button(page, 'Complete review')).toHaveCount(0)
  await button(page, 'View history').click()
  await expect(page.locator('button.record')).toHaveCount(1)
})

test('conflicting messages, untrusted statuses, direct traffic and a future head cannot pass', async ({
  page,
}) => {
  const replies = [
    () => line({ status: 'Finalized and reconciled', message: 'No evidence' }),
    () =>
      line({ ...replay(), route: { observer: { state: 'ready' }, elapsedMs: 1, completedAt: Date.now() } }),
    () => {
      const data = replay()
      data.route.observer.dispatches--
      return line(data)
    },
    () => {
      const data = replay()
      data.route.jobObserver.protectedDNS++
      return line(data)
    },
    () => line(replay()) + line({ status: 'Unconfirmed', message: 'Route lost' }),
    () => {
      const data = replay()
      data.route.observer.protectedTCP = 1
      return line(data)
    },
    () => {
      const data = replay()
      data.evidence.finalizedHead.timestamp = '0x' + (Math.floor(Date.now() / 1000) + 600).toString(16)
      return line(data)
    },
  ]
  let received = 0
  await start(page, () => replies[received++]())
  for (let i = 0; i < replies.length; i++) {
    await button(page, i ? 'Retry through Nym' : 'Verify through Nym').click()
    await expect.poll(() => received).toBe(i + 1)
    await expect(page.getByRole('status')).toContainText('Unconfirmed')
    await expect(button(page, 'Complete review')).toHaveCount(0)
  }
})

test('a suspended review expires on return and cannot claim stale evidence', async ({ page }) => {
  await page.clock.setFixedTime(new Date())
  await start(page, () => line(replay()))
  await button(page, 'Verify through Nym').click()
  await expect(button(page, 'Complete review')).toBeEnabled()
  await page.clock.setFixedTime(new Date(Date.now() + 240000))
  await page.evaluate(() => window.dispatchEvent(new Event('pageshow')))
  await expect(page.getByRole('status')).toContainText('expired')
  await expect(button(page, 'Complete review')).toHaveCount(0)
  await page.clock.setFixedTime(new Date())
  await button(page, 'Retry through Nym').click()
  await expect(button(page, 'Complete review')).toBeEnabled()
  await page.clock.setFixedTime(new Date(Date.now() + 240000))
  await button(page, 'Complete review').click()
  await expect(page.getByRole('status')).toContainText('expired')
  await button(page, 'Local history').click()
  await expect(page.getByText('No saved reviews')).toBeVisible()
})

test('an earlier file read cannot replace a newly selected example proposal', async ({ page }) => {
  await page.addInitScript(() => {
    File.prototype.arrayBuffer = () =>
      new Promise<ArrayBuffer>((resolve) =>
        window.addEventListener(
          'release-test-file',
          () => resolve(new TextEncoder().encode('invalid').buffer),
          {
            once: true,
          },
        ),
      )
  })
  await start(page, () => line(replay()))
  await button(page, 'Before signing').click()
  await page.getByLabel('Choose json file').setInputFiles({
    name: 'proposal.json',
    mimeType: 'application/json',
    buffer: Buffer.from('invalid'),
  })
  await button(page, 'Load example A').click()
  await page.evaluate(async () => {
    window.dispatchEvent(new Event('release-test-file'))
    await new Promise(requestAnimationFrame)
  })
  await button(page, 'Compare locally').click()
  await expect(page.getByRole('heading', { name: 'Matches proposal' })).toBeVisible()
})
