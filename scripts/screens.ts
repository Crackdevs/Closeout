import { mkdir } from 'node:fs/promises'
import { chromium } from '@playwright/test'
const out = process.argv[2] ?? 'test-results/screens'
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'chrome' : undefined })
try {
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  page.setDefaultTimeout(60000)
  page.on('pageerror', (error) => console.error(error.message))
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text().slice(0, 140))
  })
  await page.goto('http://127.0.0.1:43156/')
  await page.getByText('Finalized and reconciled').waitFor()
  await page.evaluate(() => document.fonts.ready)
  for (const width of [1440, 1280, 1024, 768, 620, 390, 360]) {
    await page.setViewportSize({ width, height: width < 500 ? 844 : 980 })
    for (const mode of ['match', 'changed']) {
      if (mode === 'changed') await page.getByText('Change one recipient').click()
      await page.mouse.move(0, 0)
      await page.evaluate(() => window.scrollTo(0, 0))
      const field = page.getByRole('searchbox')
      if (width < 600) await field.focus()
      const fits = await field.evaluate((input: HTMLInputElement) => {
        const probe = document.createElement('canvas').getContext('2d')
        if (!probe) throw Error('Text measurement unavailable')
        const style = getComputedStyle(input, '::placeholder')
        probe.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily
        return input.clientWidth >= probe.measureText(input.placeholder).width
      })
      if (!fits) throw Error('Search hint clips at ' + width + 'px')
      if (width < 600) {
        await field.press('Escape')
        await page.evaluate(() => window.scrollTo(0, 0))
      }
      const name = mode + '-' + width
      await page.screenshot({ path: out + '/' + name + '.png', fullPage: true })
      console.log(name, await page.evaluate(() => [document.body.scrollWidth, document.body.scrollHeight]))
    }
    await page.getByText('Restore list').click()
  }
  const buttons = (name: string | RegExp) => page.getByRole('button', { name })
  const take = async (name: string, fullPage = false) => {
    await page.mouse.move(0, 0)
    await page.screenshot({ path: out + '/' + name + '.png', fullPage })
  }
  await page.setViewportSize({ width: 1366, height: 768 })
  await buttons('Swap two amounts').click()
  await buttons(/^Exceptions/).click()
  await take('issues')
  await buttons('Change one recipient').click()
  await buttons(/^Inspect P002/).click()
  await take('detail')
  await page.setViewportSize({ width: 360, height: 780 })
  await take('detailmobile')
  await page.keyboard.press('Escape')
  await buttons('Open navigation').click()
  await buttons('Nym routing report').click()
  await take('route')
  await page.keyboard.press('Escape')
  await buttons('View evidence').click()
  await take('receipt')
  await page.keyboard.press('Escape')
  await buttons('Start local review').click()
  await buttons('Load example A').click()
  await take('form', true)
  await page.setViewportSize({ width: 1280, height: 900 })
  await take('local', true)
} finally {
  await browser.close()
}
