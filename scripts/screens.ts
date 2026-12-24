import { mkdir } from 'node:fs/promises'
import { chromium } from '@playwright/test'
const out = process.argv[2] ?? 'test-results/screens'
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'chrome' : undefined })
try {
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  page.on('pageerror', (error) => console.error(error.message))
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text().slice(0, 140))
  })
  await page.goto('http://127.0.0.1:43156/')
  await page.getByText('Finalized and reconciled').waitFor({ timeout: 5000 })
  await page.evaluate(() => document.fonts.ready)
  for (const width of [1440, 1280, 1024, 768, 620, 390, 360]) {
    await page.setViewportSize({ width, height: width < 500 ? 844 : 980 })
    for (const mode of ['match', 'changed']) {
      if (mode === 'changed') await page.getByText('Change one recipient').click()
      await page.evaluate(() => window.scrollTo(0, 0))
      const name = mode + '-' + width
      await page.screenshot({ path: out + '/' + name + '.png', fullPage: true })
      console.log(name, await page.evaluate(() => [document.body.scrollWidth, document.body.scrollHeight]))
    }
    await page.getByText('Restore list').click()
  }
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.getByText('Start local review').click()
  await page.getByText('Load example A').click()
  await page.screenshot({ path: out + '/local.png', fullPage: true })
} finally {
  await browser.close()
}
