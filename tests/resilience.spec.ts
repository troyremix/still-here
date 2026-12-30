import { button, expect, restore, setFile, tap, test } from './support'

declare global {
  interface Window {
    grantLens: () => void
    pendingLens: MediaStreamTrack
  }
}

test('a late permission grant after closing the camera immediately releases its track', async ({
  page: p,
}) => {
  await p.addInitScript(() => {
    Object.defineProperty(MediaDevices.prototype, 'getUserMedia', {
      value: () =>
        new Promise<MediaStream>((resolve) => {
          const canvas = document.createElement('canvas')
          const drawing = canvas.getContext('2d')!
          const feed = canvas.captureStream()
          drawing.fillRect(0, 0, 40, 40)
          Object.assign(window, { pendingLens: feed.getVideoTracks()[0], grantLens: () => resolve(feed) })
        }),
    })
  })
  await p.goto('./')
  await p.waitForFunction(() => 'pendingLens' in window)
  await expect(button(p, '拍摄')).toBeDisabled()
  await tap(p, '打开相册')
  await expect(p.locator('.gallery')).toBeVisible()
  await p.evaluate(() => window.grantLens())
  await p.waitForFunction(() => window.pendingLens.readyState === 'ended')
  await expect(p.locator('video')).toHaveCount(0)
})

test('an unreadable HEIC explains conversion and a failed last store write leaves an exportable draft', async ({
  page: p,
}) => {
  await p.context().grantPermissions(['camera'])
  await p.goto('./#photos')
  await setFile(p, '导入照片', {
    name: 'IMG_005.HEIC',
    mimeType: '',
    buffer: Buffer.from('unreadable HEIC'),
  })
  await expect(p.getByRole('alert')).toContainText('HEIC')
  await expect(p.getByRole('alert')).toContainText('JPEG')
  await tap(p, '关闭')
  await tap(p, '返回相机')
  await expect(button(p, '拍摄')).toBeEnabled()
  await p.evaluate(() => {
    const real = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = new Proxy(real, {
      apply(target, store: IDBObjectStore, args) {
        if (store.name === 'thumbs') {
          IDBObjectStore.prototype.put = real
          throw new DOMException('quota test', 'QuotaExceededError')
        }
        return Reflect.apply(target, store, args)
      },
    })
  })
  await tap(p, '拍摄')
  await expect(p.locator('dialog [role=alert]')).toContainText('空间不足')
  const counts = await p.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const q = indexedDB.open('still-here-local')
      q.onsuccess = () => resolve(q.result)
      q.onerror = () => reject(q.error)
    })
    try {
      const names = ['books', 'frames', 'originals', 'thumbs']
      const tx = db.transaction(names)
      return await Promise.all(
        names.map(
          (name) =>
            new Promise<number>((resolve, reject) => {
              const q = tx.objectStore(name).count()
              q.onsuccess = () => resolve(q.result)
              q.onerror = () => reject(q.error)
            }),
        ),
      )
    } finally {
      db.close()
    }
  })
  expect(counts).toEqual([0, 0, 0, 0])
  const size = await p
    .getByRole('link', { name: '下载原片' })
    .evaluate(async (a: HTMLAnchorElement) => (await (await fetch(a.href)).blob()).size)
  expect(size).toBeGreaterThan(1000)
  await tap(p, '关闭')
  await tap(p, '拍摄')
  await expect(button(p, '最近照片')).toBeVisible()
})

test('split comparison stays fixed and a slow swipe turns one photo without opening a dialog', async ({
  page: p,
}) => {
  await restore(p)
  await tap(p, '对比')
  const wipe = p.getByRole('slider', { name: '滑动对比' })
  await expect(wipe).toHaveValue('50')
  const image = p.locator('.reveal-mask img')
  await expect(image).toBeVisible()
  const size = await image.boundingBox()
  // The transparent range extends half a native thumb beyond each edge.
  // The camera image itself is the intended 0–100% coordinate space.
  const r = (await p.locator('.reveal').boundingBox())!
  const x = r.x + r.width / 2,
    y = r.y + r.height / 2
  await p.mouse.move(x, y)
  await p.mouse.down()
  await p.mouse.move(r.x + r.width * 0.17, y, { steps: 6 })
  await p.mouse.up()
  expect(+(await wipe.inputValue())).toBeCloseTo(17, 0)
  expect(await image.boundingBox()).toEqual(size)
  await wipe.press('End')
  await expect(wipe).toHaveValue('100')
  await wipe.press('ArrowLeft')
  await expect(wipe).toHaveValue('99.9')
  await tap(p, '并排')
  await expect(p.locator('.side-by-side img')).toHaveCount(2)
  await tap(p, '返回照片')
  const main = (await p.locator('.lightbox').boundingBox())!
  const sx = main.x + main.width / 2,
    sy = main.y + main.height / 2
  await p.mouse.move(sx, sy)
  await p.mouse.down()
  await p.mouse.move(sx + 30, sy)
  await p.waitForTimeout(330)
  await p.mouse.move(sx + 122, sy)
  await p.mouse.up()
  await expect(p.locator('.viewer h1')).toHaveText('2025年11月16日')
  await expect(p.getByRole('dialog')).toHaveCount(0)
  await p.locator('.filmstrip button').first().tap()
  await expect(p.locator('.viewer h1')).toHaveText('2025年4月6日')
})
