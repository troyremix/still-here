// Serve two releases on the same loopback origin. Each engine uses a new
// disposable browser profile. The only photos here are the public demo ZIP.
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname } from 'node:path'
import { chromium, webkit } from '@playwright/test'

const revision = process.argv[2] || 'origin/gh-pages'
const prior = execFileSync('git', ['rev-parse', '--verify', '--end-of-options', revision + '^{commit}'], {
  encoding: 'utf8',
}).trim()
const scope = '/still-here/'
const types = {
  '.js': 'text/javascript',
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain',
}
function file(current, name) {
  return current
    ? readFileSync('dist-pages/' + name)
    : execFileSync('git', ['show', prior + ':' + name], {
        maxBuffer: 12 * 1024 * 1024,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
}
assert(
  !file(false, 'sw.js').equals(file(true, 'sw.js')),
  '两个版本的离线缓存相同，请指定要测试的旧 gh-pages 提交。',
)
let current = false
const host = createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost')
  if (url.pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html' })
    return res.end('<!doctype html><title>Release check</title>')
  }
  const name = url.pathname.slice(scope.length) || 'index.html'
  if (
    url.pathname.startsWith(scope) &&
    /^(?:(?:assets|images|fonts)\/)?[\w.-]+$/.test(name) &&
    types[extname(name)]
  ) {
    try {
      const content = file(current, name)
      res.writeHead(200, { 'Content-Type': types[extname(name)], 'Cache-Control': 'no-store' })
      return res.end(content)
    } catch {
      /* A release may not have a particular asset. */
    }
  }
  res.writeHead(404).end()
})
await new Promise((resolve, reject) => {
  host.once('error', reject)
  host.listen(0, '127.0.0.1', resolve)
})
const base = 'http://127.0.0.1:' + host.address().port + scope
async function snapshot() {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open('still-here-local')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  try {
    const keys = ['books', 'frames', 'originals', 'thumbs']
    const tx = db.transaction(keys)
    const data = await Promise.all(
      keys.map(
        (k) =>
          new Promise((resolve, reject) => {
            const r = tx.objectStore(k).getAll()
            r.onsuccess = () => resolve(r.result)
            r.onerror = () => reject(r.error)
          }),
      ),
    )
    for (const files of data.slice(2)) {
      for (const row of files) {
        row.bytes = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', row.bytes)))
      }
    }
    return data
  } finally {
    db.close()
  }
}
// The same screens can exist in both versions. Check the module actually
// selected by the browser, including the offline navigation after upgrade.
async function checkEntry(page, updated) {
  const src = await page.locator('script[type="module"][src]').getAttribute('src')
  const index = file(updated, 'index.html')
  assert(src && index.includes('src="' + src + '"'), '浏览器载入了其他版本的应用入口。' + src)
  return src
}
async function untilReady(check) {
  const deadline = Date.now() + 45000
  while (!(await check())) {
    assert(Date.now() < deadline, '新版离线缓存未按时就绪')
    await delay(150)
  }
}
async function verify(engine) {
  current = false
  const browser = await engine.launch({
    executablePath:
      engine === chromium && existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : engine.executablePath(),
  })
  try {
    const context = await browser.newContext({
      hasTouch: true,
      isMobile: true,
      locale: 'zh-CN',
      viewport: { width: 390, height: 844 },
    })
    const errors = []
    context.on('page', (p) => p.on('pageerror', (e) => errors.push(e.message)))
    console.log(engine.name() + ' 在旧版本中写入旧格式照片…')
    const old = await context.newPage()
    const tap = (name) => old.getByRole('button', { name, exact: true }).first().click()
    await old.goto(base)
    const oldEntry = await checkEntry(old, false)
    await old.waitForFunction(() => !!navigator.serviceWorker.controller)
    await tap('设置')
    if (await old.locator('.studio').count()) await tap('存储与备份')
    await tap('从备份恢复')
    const pick = old.waitForEvent('filechooser')
    await tap('选择备份文件')
    await (await pick).setFiles('docs/examples/Still-Here-Four-Seasons.zip')
    await tap('确认恢复')
    await old.locator('.album-image img, .in-view img').waitFor()
    const before = await old.evaluate(snapshot)
    assert.deepEqual(
      before.map((a) => a.length),
      [1, 4, 4, 4],
    )
    assert.equal(before[0][0].anchors.length, 2)
    const link = old.url()
    console.log(engine.name() + ' 保持旧页面打开，安装新版离线缓存…')
    current = true
    await old.evaluate(async () => {
      const sw = await navigator.serviceWorker.ready
      await sw.update()
    })
    await untilReady(() =>
      old.evaluate(async () => (await navigator.serviceWorker.ready).waiting?.state === 'installed'),
    )
    console.log(engine.name() + ' 关闭旧版后重新打开原地址…')
    // Inspect worker activation from outside the app's scope. Opening a
    // new client too early can keep the old service worker in control.
    const app = await context.newPage()
    await app.goto(new URL('/', base).href)
    await old.close()
    // An activated registration can briefly refer to the previous worker.
    // Resolve each async browser check before deciding to navigate.
    const nextEntry = file(true, 'index.html')
      .toString()
      .match(/src="([^"]*\/assets\/index-[^"]+\.js)"/)?.[1]
    assert(nextEntry)
    await untilReady(() =>
      app.evaluate(
        async ({ scope, entry }) => {
          const registration = await navigator.serviceWorker.getRegistration(scope)
          if (registration?.active?.state !== 'activated' || registration.waiting || registration.installing)
            return false
          const doc = await caches.match(new URL('index.html', scope), { ignoreSearch: true })
          return !!doc && (await doc.text()).includes(entry)
        },
        { scope: base, entry: nextEntry },
      ),
    )
    await app.goto(link)
    const newEntry = await checkEntry(app, true)
    console.log(engine.name() + ' 已核对入口 ' + oldEntry + ' → ' + newEntry)
    await app.locator('.in-view img').waitFor()
    await app.locator('.filmstrip img').first().waitFor()
    assert.equal(await app.locator('.viewer').count(), 1)
    assert.doesNotMatch(await app.locator('body').innerText(), /摄影书|书架/)
    await app.waitForFunction(() => !!navigator.serviceWorker.controller)
    await context.setOffline(true)
    await app.reload()
    await checkEntry(app, true)
    await app.locator('.in-view img').waitFor()
    await app.waitForFunction(() => document.querySelectorAll('.filmstrip img').length === 4)
    assert.deepEqual(await app.evaluate(snapshot), before)

    // A restored record must also be available from the new offline camera.
    // Selecting a reference requires no camera permission or database writes.
    await app.goto(base)
    await app.reload()
    await checkEntry(app, true)
    await app.locator('.studio').waitFor()
    await app.getByRole('button', { name: '复拍', exact: true }).click()
    const recent = app.getByRole('region', { name: '最近' }).getByRole('button', { name: /^复拍 / })
    await recent.first().waitFor()
    assert.equal(await recent.count(), 1)
    assert.match(await recent.getAttribute('aria-label'), /2026\.01\.24/)
    await recent.click()
    await app.locator('.studio-ghost img').waitFor({ state: 'attached' })
    assert.deepEqual(await app.evaluate(snapshot), before)
    // Replay the earlier release on this loopback server only. This gives
    // the new refresh button a real second Workbox build to install even
    // when the prior release predates the button. No tabs are closed.
    await context.setOffline(false)
    await app.getByRole('button', { name: '设置', exact: true }).click()
    const refresh = app.getByRole('button', { name: '刷新', exact: true })
    await refresh.click()
    await app.getByText('已是最新版', { exact: true }).waitFor()
    current = false
    if (engine === chromium) {
      // Cover a ready worker here. On WebKit the tap itself must discover it.
      await app.evaluate(async () => (await navigator.serviceWorker.ready).update().then(() => {}))
      await untilReady(() =>
        app.evaluate(async () => (await navigator.serviceWorker.ready).waiting?.state === 'installed'),
      )
    }
    await Promise.all([app.waitForEvent('load'), refresh.click()])
    await checkEntry(app, false)
    assert.deepEqual(await app.evaluate(snapshot), before)
    await context.setOffline(true)
    await app.reload()
    await checkEntry(app, false)
    assert.deepEqual(await app.evaluate(snapshot), before)
    console.log(engine.name() + ' 点击刷新后已在原窗口切换构建，离线重开和照片校验通过。')
    assert.deepEqual(errors, [])
    console.log(
      engine.name() +
        ' 从 ' +
        prior.slice(0, 7) +
        ' 升级、重开、离线复查和复拍选图已通过。同机位关系、照片信息、参考点、原片和预览均一致。',
    )
  } finally {
    await browser.close()
  }
}
try {
  for (const engine of [chromium, webkit]) await verify(engine)
} finally {
  host.close()
  host.closeAllConnections()
}
