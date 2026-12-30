import { expect, tap, setFile, test, backup } from './support'
import { sitePath } from '../site-path'

test('first load caches all local assets and a cold reload works offline', async ({ page: p, context }) => {
  const origins = new Set<string>()
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) origins.add(new URL(r.url()).origin)
  })
  await p.goto('./?classic=1')
  await tap(p, '设置')
  await expect(p.locator('.settings-copy')).toContainText('离线资源已就绪', { timeout: 15000 })
  await tap(p, '关闭')
  await p.waitForFunction(() => !!navigator.serviceWorker.controller)
  await context.setOffline(true)
  await p.reload()
  await expect(p.locator('.intro')).toBeVisible()
  await expect
    .poll(() =>
      p
        .locator('.sample img')
        .first()
        .evaluate((node: HTMLImageElement) => node.naturalWidth),
    )
    .toBe(1536)
  await tap(p, '滑动对比两张样片')
  await tap(p, '看四季')
  await tap(p, '冬')
  await expect(p.locator('.example-main>img')).toHaveAttribute('src', sitePath() + 'images/winter.webp')
  await tap(p, '关闭')
  await tap(p, '摄影灵感')
  await p.getByRole('button', { name: /窗外的四季/ }).click()
  const chooser = p.waitForEvent('filechooser')
  await p.locator('dialog').getByRole('button', { name: '从相册导入' }).click()
  await (await chooser).setFiles('public/images/winter.webp')
  await expect(p.getByLabel('摄影书名称')).toHaveValue('窗外的四季')
  await tap(p, '晚照')
  await expect(p.locator('.busy')).toHaveCount(0)
  await tap(p, '创建摄影书')
  await expect(p.locator('.album-image img')).toBeVisible()
  await p.reload()
  await expect(p.locator('.album-image img')).toBeVisible()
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
  await p.goto('./?classic=1')
  await tap(p, '开始拍摄')
  await expect(p.locator('.camera-info h2')).toHaveText('相机权限未开启')
  await tap(p, '重新开启相机')
  await expect(p.locator('.camera-info h2')).toHaveText('相机权限未开启')
  await setFile(p, '从相册导入', {
    name: 'bad.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from('not a photo'),
  })
  await expect(p.locator('[role=alert]')).toContainText('无法读取')
  await tap(p, '关闭提示')
  await setFile(p, '从相册导入', 'public/images/summer.webp')
  await expect(p.locator('.edit-image img')).toBeVisible()
  await tap(p, '关闭编辑')
  await tap(p, '继续编辑')
  await expect(p.locator('.edit-image img')).toBeVisible()
  await tap(p, '关闭编辑')
  await tap(p, '放弃')
  await expect(p.locator('.welcome')).toBeVisible()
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
