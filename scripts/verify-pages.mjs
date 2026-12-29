import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, webkit } from '@playwright/test'

const base = new URL(process.env.PAGES_URL || 'https://troyremix.github.io/still-here/')
const dist = fileURLToPath(new URL('../dist-pages/', import.meta.url))
const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
const demo = fileURLToPath(new URL('../docs/examples/Still-Here-Four-Seasons.zip', import.meta.url))
assert(
  base.protocol === 'https:' &&
    base.pathname.endsWith('/') &&
    !base.search &&
    !base.hash &&
    !base.username &&
    !base.password,
  'PAGES_URL 应为结尾带斜线的 HTTPS 站点地址。',
)

async function checkAsset(name) {
  const url = new URL(name === 'index.html' ? './' : name, base)
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(25000) })
  assert.equal(response.status, 200, 'HTTP ' + response.status + ' ' + name)
  const actual = Buffer.from(await response.arrayBuffer())
  const expected = await readFile(join(dist, name))
  assert(actual.equals(expected), '线上文件和本地构建不一致，请确认部署及缓存状态。文件 ' + name)
  if (name.endsWith('.js')) assert.match(response.headers.get('content-type') || '', /javascript/)
}

async function checkBuild() {
  const files = (await readdir(dist, { recursive: true, withFileTypes: true }))
    .filter((item) => item.isFile())
    .map((item) => relative(dist, join(item.parentPath, item.name)).split(sep).join('/'))
  assert(files.includes('index.html') && files.includes('sw.js') && files.includes('manifest.webmanifest'))
  for (let start = 0; start < files.length; start += 4) {
    await Promise.all(files.slice(start, start + 4).map(checkAsset))
  }
  console.log('线上文件与本地构建一致，共 ' + files.length + ' 个。')
}

async function checkBrowser(engine) {
  const isChromium = engine === chromium
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy
  const browser = await engine.launch({
    ...(proxy ? { proxy: { server: proxy } } : {}),
    executablePath:
      isChromium && existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : engine.executablePath(),
    args: isChromium ? ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] : [],
  })
  try {
    // Each run has a fresh, disposable photo library. Only use the bundled synthetic demo.
    const context = await browser.newContext({
      locale: 'zh-CN',
      isMobile: true,
      hasTouch: true,
      viewport: { width: 390, height: 844 },
      reducedMotion: 'reduce',
    })
    if (!isChromium) await context.grantPermissions(['camera'], { origin: base.origin })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(30000)
    const tap = (name) => page.getByRole('button', { name, exact: true }).first().click()
    const response = await page.goto(base.href)
    assert.equal(response?.status(), 200)
    await page.locator('.welcome').waitFor()
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.ready).scope), base.href)
    await context.setOffline(true)
    await page.reload()
    await page.waitForFunction(() => document.querySelector('.sample img')?.naturalWidth > 0)
    const slider = page.locator('.sample .wipe input')
    await slider.press('End')
    assert.equal(await slider.inputValue(), '100')
    await tap('设置')
    const label = await page.locator('.attribution').innerText()
    assert(label.trim().endsWith('v' + version), '离线重开的应用版本与本次发布不一致。' + label)
    console.log(engine.name() + ' 离线重开版本 v' + version)
    await tap('从备份恢复')
    const chooser = page.waitForEvent('filechooser')
    await tap('选择备份文件')
    await (await chooser).setFiles(demo)
    await tap('确认恢复')
    await page.locator('.album-image img').waitFor()
    assert.equal(await page.locator('.frame-top .text-btn').innerText(), '4 / 4')
    await tap('再拍一张')
    await page.locator('.ghost img').waitFor()
    assert.equal(await page.locator('.viewfinder .target').count(), 2)
    await tap('轮廓')
    await page.waitForFunction(() => {
      const canvas = document.querySelector('.viewfinder .outline-ghost')
      return canvas?.width > 300 && +getComputedStyle(canvas).opacity > 0
    })
    await tap('拍摄')
    await page.locator('.edit-image img').waitFor()
    await tap('留下这张')
    await page.getByRole('button', { name: '5 / 5', exact: true }).waitFor()
    await tap('制作对照页')
    await page.locator('.pair-sheet img').waitFor()
    assert.deepEqual(errors, [])
    console.log(
      engine.name() + ' 已通过线上启动、离线重开、滑动样片、旧版恢复、局部与轮廓残影、虚拟复拍和对照页检查。',
    )
  } finally {
    await browser.close()
  }
}

await checkBuild()
if (!process.argv.includes('--static-only')) {
  for (const browser of [chromium, webkit]) await checkBrowser(browser)
}
