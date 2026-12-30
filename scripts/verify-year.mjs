// Optional, larger-scale integration check. Use only the four public samples.
// Archive and browser profiles live in temporary directories, never in Git.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, webkit } from '@playwright/test'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { preview } from 'vite'

const manifest = 'still-here.json'
const seasons = unzipSync(await readFile('docs/examples/Still-Here-Four-Seasons.zip'))
const example = JSON.parse(strFromU8(seasons[manifest]))
const files = {}
const photos = Array.from({ length: 365 }, (_, index) => {
  const original = example.photos[index % example.photos.length]
  const day = index + 1
  const path = 'photos/' + String(day).padStart(5, '0') + '.webp'
  files[path] = seasons[original.path]
  return {
    ...original,
    id: 'day' + day,
    created: day,
    at: new Date(Date.UTC(2025, 0, day, 8, 30)).toISOString().slice(0, 16),
    note: '序号 ' + day,
    path,
  }
})
const book = { ...example.book, baseId: photos[0].id, title: '窗边的一年 · 365', unexported: photos.length }
files[manifest] = strToU8(JSON.stringify({ ...example, book, photos }))

async function compare(path) {
  const output = unzipSync(await readFile(path))
  const data = JSON.parse(strFromU8(output[manifest]))
  assert.equal(Object.keys(output).length, photos.length + 1)
  assert.equal(data.photos.length, photos.length)
  assert.equal(data.book.baseId, data.photos[0].id)
  for (const key of ['title', 'memo', 'anchors', 'ratio', 'look', 'lookVersion', 'opacity', 'mode']) {
    assert.deepEqual(data.book[key], book[key])
  }
  for (const [index, original] of photos.entries()) {
    const saved = data.photos[index]
    assert.equal(saved.bookId, data.book.id)
    for (const key of [
      'at',
      'created',
      'note',
      'color',
      'adjust',
      'width',
      'height',
      'mime',
      'crc',
      'bytes',
    ]) {
      assert.deepEqual(saved[key], original[key], key + ' / ' + original.at)
    }
    assert.equal(Buffer.compare(output[saved.path], files[original.path]), 0, original.at)
  }
}

async function verify(engine, base, zip) {
  const browser = await engine.launch({
    executablePath:
      engine === chromium && existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : engine.executablePath(),
  })
  try {
    const context = await browser.newContext({
      locale: 'zh-CN',
      hasTouch: true,
      isMobile: true,
      reducedMotion: 'reduce',
      viewport: { width: 390, height: 844 },
    })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const tap = (name) => page.getByRole('button', { name, exact: true }).first().click()
    const showDay = (day) =>
      page.waitForFunction(
        ({ note, at }) => {
          const image = document.querySelector('.album-image img')
          return (
            document.querySelector('.image-note p')?.textContent === note &&
            image?.alt.includes(at.slice(0, 10).replaceAll('-', '.')) &&
            image.naturalWidth > 0
          )
        },
        photos[day - 1],
      )
    page.setDefaultTimeout(35000)
    await page.goto(base)
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    await context.setOffline(true)
    await page.reload()
    await page.locator('.studio').waitFor()
    await tap('设置')
    await tap('存储与备份')
    const version = JSON.parse(await readFile('package.json', 'utf8')).version
    assert(
      (await page.locator('.attribution').filter({ hasText: 'STILL HERE' }).innerText()).endsWith(
        'v' + version,
      ),
    )
    await tap('从备份恢复')
    const chooser = page.waitForEvent('filechooser')
    await tap('选择备份文件')
    await (await chooser).setFiles(zip)
    console.log(engine.name(), '开始离线恢复 365 张样片…')
    const start = Date.now()
    await tap('确认恢复')
    const result = page.locator('.album-image img, .error-line').first()
    await result.waitFor({ timeout: 480000 })
    assert.equal(await result.evaluate((el) => el.tagName), 'IMG', await result.textContent())
    await showDay(365)
    const restore = Date.now() - start
    assert.equal(await page.locator('.time-scroller .colors i').count(), 365)
    const slider = page.getByRole('slider', { name: '时间色带' })
    const rect = await slider.boundingBox()
    const x = (day) => rect.x + (rect.width * (day - 0.5)) / photos.length
    const y = rect.y + rect.height / 2
    for (const [from, to] of [
      [365, 1],
      [1, 183],
      [183, 365],
    ]) {
      // Reproduce the WebKit regression without dragging beyond the element.
      await page.mouse.move(Math.max(rect.x + 5, Math.min(rect.x + rect.width - 5, x(from))), y)
      await page.mouse.down()
      const target =
        to === 1 ? rect.x + rect.width * 0.001 : to === photos.length ? rect.x + rect.width * 0.999 : x(to)
      await page.mouse.move(target, y, { steps: 40 })
      await page.mouse.up()
      assert.equal(await slider.inputValue(), String(to - 1))
      await showDay(to)
    }
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    // Accurate single-frame steps must still work even if there are more
    // dates than screen pixels.
    await tap('前一张')
    await showDay(364)
    await tap('后一张')
    await showDay(365)
    await tap('365 / 365')
    const grid = page.locator('dialog .pick')
    await grid.first().locator('img').waitFor()
    assert.equal(await grid.count(), 365)
    assert((await grid.locator('img').count()) < 80, '缩略图应按需载入')
    await grid.last().scrollIntoViewIfNeeded()
    await grid.last().locator('img').waitFor()
    await grid.last().click()
    const reopened = Date.now()
    await page.reload()
    await showDay(365)
    const reopen = Date.now() - reopened
    const backupStart = Date.now()
    await tap('管理摄影书')
    await page.getByRole('button', { name: /备份这本摄影书/ }).click()
    const button = page.getByRole('button', { name: '下载备份', exact: true })
    await button.waitFor({ timeout: 180000 })
    const download = page.waitForEvent('download', { timeout: 180000 })
    await button.click()
    const path = await (await download).path()
    const backup = Date.now() - backupStart
    await compare(path)

    // One recent reference per record, all 365 dates available on demand.
    await page.goto(base)
    await page.locator('.studio').waitFor()
    await tap('复拍')
    const recent = page.getByRole('region', { name: '最近' }).getByRole('button', { name: /^复拍 / })
    await recent.first().waitFor()
    assert.equal(await recent.count(), 1)
    assert.match(await recent.getAttribute('aria-label'), /2025\.12\.31/)
    await tap('全部')
    const choices = page.getByRole('dialog', { name: '全部照片' }).getByRole('button', { name: /^复拍 / })
    await choices.first().locator('img').waitFor()
    assert.equal(await choices.count(), 365)
    assert((await choices.locator('img').count()) < 80, '复拍缩略图应按需载入')
    await choices.last().scrollIntoViewIfNeeded()
    await choices.last().locator('img').waitFor()
    assert.match(await choices.last().getAttribute('aria-label'), /2025\.01\.01/)
    await choices.last().click()
    await page.locator('.studio-ghost img').waitFor({ state: 'attached' })
    assert.deepEqual(errors, [])
    console.log(engine.name(), '全年原片、元数据和复拍选图核对通过，耗时单位为毫秒', {
      restore,
      reopen,
      backup,
    })
  } finally {
    await browser.close()
  }
}

assert(existsSync('dist-pages/sw.js'), '请先运行 npm run build:pages')
const dir = await mkdtemp(join(tmpdir(), 'still-here-year-'))
try {
  const input = join(dir, 'sample.zip')
  await writeFile(input, zipSync(files, { level: 0 }))
  const host = await preview({ mode: 'pages', preview: { host: '127.0.0.1', port: 0, open: false } })
  try {
    const base = 'http://127.0.0.1:' + host.httpServer.address().port + host.config.base
    for (const engine of [chromium, webkit]) await verify(engine, base, input)
  } finally {
    await host.close()
  }
} finally {
  await rm(dir, { recursive: true, force: true })
}
