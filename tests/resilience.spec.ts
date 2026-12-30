import { readFile } from 'node:fs/promises'
import { button, expect, getFile, setFile, tap, test } from './support'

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
  await p.goto('./?classic=1')
  await tap(p, '开始拍摄')
  await p.waitForFunction(() => 'pendingLens' in window)
  await expect(button(p, '拍摄')).toBeDisabled()
  await tap(p, '关闭相机')
  await expect(p.locator('.welcome')).toBeVisible()
  await p.evaluate(() => window.grantLens())
  await p.waitForFunction(() => window.pendingLens.readyState === 'ended')
  await expect(p.locator('video')).toHaveCount(0)
})

test('an unreadable HEIC explains conversion and a failed last store write leaves an exportable draft', async ({
  page: p,
}) => {
  await p.goto('./?classic=1')
  await setFile(p, '从相册导入', {
    name: 'IMG_005.HEIC',
    mimeType: '',
    buffer: Buffer.from('unreadable HEIC'),
  })
  await expect(p.getByRole('alert')).toContainText('HEIC')
  await expect(p.getByRole('alert')).toContainText('JPEG')
  await tap(p, '关闭提示')
  const image = 'public/images/spring.webp'
  await setFile(p, '从相册导入', image)
  await p.getByLabel('摄影书名称').fill('一扇窗')
  await p.getByLabel('这一刻').fill('请留下这张照片')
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
  await tap(p, '创建摄影书')
  await expect(p.locator('.error-line')).toContainText('空间不足')
  await expect(p.getByLabel('这一刻')).toHaveValue('请留下这张照片')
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
  const downloaded = await getFile(p, '先下载原片')
  expect(downloaded.buffer.equals(await readFile(image))).toBeTruthy()
  await tap(p, '创建摄影书')
  await expect(p.locator('.image-note p')).toHaveText('请留下这张照片')
  await expect(p.locator('.frame-top')).toContainText('1 / 1')
})

test('the cover wipe tracks touches and keys, and a slow swipe changes dates without opening a dialog', async ({
  page: p,
}) => {
  await p.goto('./?classic=1')
  const wipe = p.getByRole('slider', { name: '滑动对比' })
  await expect(wipe).toHaveValue('50')
  await expect(p.locator('.season-pair')).toContainText('224')
  const r = (await wipe.boundingBox())!
  const x = r.x + r.width / 2,
    y = r.y + r.height / 2
  await p.mouse.move(x, y)
  await p.mouse.down()
  await p.mouse.move(r.x + r.width * 0.17, y, { steps: 6 })
  await p.mouse.up()
  expect(+(await wipe.inputValue())).toBeCloseTo(17, 0)
  await expect(p.locator('.sample-dates span').first()).toHaveCSS('opacity', '0')
  await wipe.press('End')
  await expect(wipe).toHaveValue('100')
  await expect(p.locator('.sample-dates span').last()).toHaveCSS('opacity', '0')
  await wipe.press('ArrowLeft')
  await expect(wipe).toHaveValue('99')
  await tap(p, '下一组样片')
  await expect(wipe).toHaveValue('50')
  await expect(p.locator('.sample-dates')).toContainText('2025.07.18')
  await tap(p, '滑动对比两张样片')
  await tap(p, '看四季')
  await expect(p.getByRole('dialog').locator('.example-main img')).toHaveAttribute('alt', /夏天/)
  await tap(p, '关闭')
  await tap(p, '设置')
  await tap(p, '从备份恢复')
  await setFile(p, '选择备份文件', 'docs/examples/Still-Here-Four-Seasons.zip')
  await tap(p, '确认恢复')
  await expect(p.locator('.contact-strip img')).toHaveCount(4)
  const main = (await p.locator('.album-image').boundingBox())!
  const sx = main.x + main.width / 2,
    sy = main.y + main.height / 2
  await p.mouse.move(sx, sy)
  await p.mouse.down()
  await p.mouse.move(sx + 30, sy)
  // Remain down longer than the 240ms long-press threshold.
  await p.waitForTimeout(330)
  await expect(p.locator('.first-label')).toHaveCount(0)
  await p.mouse.move(sx + 65, sy)
  await p.mouse.up()
  await expect(button(p, '3 / 4')).toBeVisible()
  await expect(p.getByRole('dialog')).toHaveCount(0)
  const scrub = (await p.getByRole('slider', { name: '时间色带' }).boundingBox())!
  await p.touchscreen.tap(scrub.x + scrub.width * 0.15, scrub.y + scrub.height / 2)
  await expect(button(p, '1 / 4')).toBeVisible()
  await expect(p.locator('.frame-top')).toContainText('2025.04.06')
})
