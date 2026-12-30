import { readFile } from 'node:fs/promises'
import { expect, tap, setFile, test, backup, first } from './support'
import { sitePath } from '../site-path'

test('first load caches all local assets and a cold reload works offline', async ({ page: p, context }) => {
  const origins = new Set<string>()
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) origins.add(new URL(r.url()).origin)
  })
  await first(p, 'public/images/winter.webp')
  await p.waitForFunction(() => !!navigator.serviceWorker.controller)
  await context.setOffline(true)
  await p.reload()
  await expect(p.locator('.in-view img')).toBeVisible()
  const file = await backup(p)
  expect(file.buffer.byteLength).toBeGreaterThan(100000)
  expect([...origins]).toEqual([new URL(p.url()).origin])
})

test('camera denial, unreadable file, retry and import', async ({ page: p }) => {
  await p.addInitScript(() => {
    Object.defineProperty(MediaDevices.prototype, 'getUserMedia', {
      value: () => Promise.reject(new DOMException('denied', 'NotAllowedError')),
    })
  })
  await p.goto('./?classic=1#welcome')
  await expect(p.locator('.studio-fallback strong')).toHaveText('相机权限未开启')
  await tap(p, '重新开启')
  await expect(p.locator('.studio-fallback strong')).toHaveText('相机权限未开启')
  await tap(p, '打开相册')
  await setFile(p, '导入照片', {
    name: 'bad.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from('not a photo'),
  })
  await expect(p.locator('dialog [role=alert]')).toContainText('无法读取')
  await tap(p, '关闭')
  await setFile(p, '导入照片', 'public/images/summer.webp')
  await expect(p.locator('.in-view img')).toBeVisible()
  const file = await backup(p)
  const { unzipSync, strFromU8 } = await import('fflate')
  const meta = JSON.parse(strFromU8(unzipSync(file.buffer)['still-here.json']))
  await p.goto('./?classic=1#books')
  await expect(p.locator('.photo-grid .photo-tile')).toHaveCount(1)
  await p.goto('./#book/' + meta.book.id)
  await expect(p.locator('.in-view img')).toBeVisible()
  await expect(p.locator('body')).not.toContainText('摄影书')
  await tap(p, '复拍')
  await expect(p.locator('.studio-ghost img')).toBeAttached()
})

test('install metadata, images, service worker and cached documents stay inside the project', async ({
  page,
  baseURL,
}) => {
  const unscoped = new Set<string>()
  page.on('request', (request) => {
    if (request.url().startsWith('http') && !request.url().startsWith(baseURL!)) unscoped.add(request.url())
  })
  await page.goto('./')
  await expect(page.locator('.studio')).toBeVisible()
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  const result = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready
    const manifestLink = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')!
    const manifest = await (await fetch(manifestLink.href)).json()
    const images = [
      ...manifest.icons.map((icon: { src: string }) => new URL(icon.src, manifestLink.href).href),
      ...Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel*="icon"]'), (link) => link.href),
    ]
    const decoded = await Promise.all(
      images.map(async (src) => {
        const image = new Image()
        image.src = src
        await image.decode()
        return image.naturalWidth
      }),
    )
    return {
      manifest: manifestLink.href,
      id: manifest.id,
      scope: manifest.scope,
      start: manifest.start_url,
      worker: registration.active?.scriptURL,
      workerScope: registration.scope,
      decoded,
    }
  })
  expect(result).toMatchObject({
    manifest: baseURL + 'manifest.webmanifest',
    id: sitePath(),
    scope: sitePath(),
    start: sitePath(),
    worker: baseURL + 'sw.js',
    workerScope: baseURL,
  })
  expect(result.decoded).toEqual(expect.arrayContaining([180, 192, 512]))
  expect([...unscoped]).toEqual([])
})

test('both settings sheets show the running release and refresh without interrupting camera or library', async ({
  page: p,
  context,
}) => {
  const { version } = JSON.parse(await readFile('package.json', 'utf8'))
  await p.goto('./')
  await p.waitForFunction(() => !!navigator.serviceWorker.controller)
  await tap(p, '设置')
  const label = p.locator('.app-update b')
  const status = p.locator('.update-status')
  await expect(label).toHaveText('v' + version)
  await tap(p, '刷新')
  await expect(status).toHaveText('已是最新版')
  await tap(p, '存储与备份')
  await expect(label).toHaveText('v' + version)
  await context.setOffline(true)
  await tap(p, '刷新')
  await expect(status).toContainText('当前离线')
  await context.setOffline(false)
  await tap(p, '刷新')
  await expect(status).toHaveText('已是最新版')
  await tap(p, '关闭')
  await tap(p, '打开相册')
  await tap(p, '相册选项')
  await tap(p, '存储与备份')
  await expect(label).toHaveText('v' + version)
})

test('a failed update can be retried, and dismissing settings cancels a pending refresh', async ({
  page: p,
}) => {
  await p.goto('./#photos')
  await p.waitForFunction(() => !!navigator.serviceWorker.controller)
  await tap(p, '相册选项')
  await tap(p, '存储与备份')
  const state = await p.evaluateHandle(async () => {
    const reg = await navigator.serviceWorker.ready
    let release = () => {}
    const task = new Promise<void>((resolve) => {
      release = resolve
    })
    const waiting = Object.assign(new EventTarget(), {
      state: 'installed',
      postMessage: () => {
        state.activated = true
      },
    })
    const state = {
      attempt: 0,
      activated: false,
      finish: async () => {
        release()
        await task
      },
    }
    Object.defineProperty(navigator.serviceWorker, 'getRegistration', {
      value: async () => ({
        scope: reg.scope,
        get waiting() {
          return state.attempt === 2 ? waiting : null
        },
        update: async () => {
          if (++state.attempt === 1) throw new TypeError('connection interrupted')
          await task
        },
      }),
    })
    return state
  })
  await tap(p, '刷新')
  await expect(p.locator('.update-status')).toContainText('更新失败')
  await tap(p, '刷新')
  await expect(p.getByRole('button', { name: '刷新' })).toBeDisabled()
  await expect.poll(() => state.evaluate((s) => s.attempt)).toBe(2)
  await tap(p, '关闭')
  await state.evaluate((s) => s.finish())
  await expect(p.locator('.gallery')).toBeVisible()
  expect(await state.evaluate((s) => s.activated)).toBe(false)
})
