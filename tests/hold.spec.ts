import type { Page } from '@playwright/test'
import { button, expect, setFile, tap, test } from './support'

// A red reference over a blue live stream makes any burned-in overlay measurable.
async function mockCamera(p: Page) {
  await p.addInitScript(() => {
    Object.defineProperty(MediaDevices.prototype, 'getUserMedia', {
      value: async () => {
        const canvas = document.createElement('canvas')
        canvas.width = 480
        canvas.height = 640
        const ctx = canvas.getContext('2d')!
        const paint = () => {
          ctx.fillStyle = document.documentElement.dataset.scene || '#ce343c'
          ctx.fillRect(0, 0, canvas.width, canvas.height)
        }
        paint()
        const stream = canvas.captureStream(15)
        const track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack
        const timer = setInterval(() => {
          if (!stream.active) return clearInterval(timer)
          paint()
          track.requestFrame?.()
        }, 60)
        return stream
      },
    })
  })
}

async function openStudio(p: Page) {
  await mockCamera(p)
  await p.goto('./')
  const shutter = button(p, '拍摄')
  await expect(shutter).toBeEnabled()
  await shutter.tap()
  await expect.poll(async () => (await photos(p)).length).toBe(1)
  if (await button(p, '退出复拍').isVisible()) await tap(p, '退出复拍')
  await tap(p, '复拍')
  await p
    .getByRole('button', { name: /^复拍 / })
    .first()
    .click()
  const hold = button(p, '按住看')
  await expect(hold).toBeEnabled()
  await expect(p.locator('.studio-ghost')).toHaveCSS('opacity', '0')
  await p.evaluate(() => {
    document.documentElement.dataset.scene = '#2372bc'
  })
  await p.waitForFunction(() => {
    const video = document.querySelector('video')!
    if (video.readyState < 2) return false
    const ctx = document.createElement('canvas').getContext('2d')!
    ctx.drawImage(video, 0, 0, 1, 1)
    return ctx.getImageData(0, 0, 1, 1).data[2] > 160
  })
  return { hold, shutter, studio: p.locator('.studio'), ghost: p.locator('.studio-ghost') }
}

async function photos(p: Page) {
  return p.evaluate(async () => {
    const read = <T>(req: IDBRequest<T>) =>
      new Promise<T>((resolve, reject) => {
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
    const db = await read(indexedDB.open('still-here-local'))
    try {
      const tx = db.transaction(['frames', 'originals'])
      const [frames, originals] = await Promise.all([
        read(tx.objectStore('frames').getAll()),
        read(tx.objectStore('originals').getAll()),
      ])
      return Promise.all(
        frames.map(async ({ id, bookId }) => {
          const file = originals.find((row) => row.id === id)
          const image = new Image()
          image.src = URL.createObjectURL(new Blob([file.bytes], { type: file.mime }))
          await image.decode()
          URL.revokeObjectURL(image.src)
          const canvas = document.createElement('canvas')
          canvas.width = image.naturalWidth
          canvas.height = image.naturalHeight
          const ctx = canvas.getContext('2d')!
          ctx.drawImage(image, 0, 0)
          const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data
          const solid = (rgb: number[]) => rgba.every((v, i) => i % 4 === 3 || Math.abs(v - rgb[i % 4]) < 10)
          return { id, bookId, red: solid([206, 52, 60]), blue: solid([35, 114, 188]) }
        }),
      )
    } finally {
      db.close()
    }
  })
}

test('hold previews only, sliding back cancels, releasing over the shutter saves one clean repeat', async ({
  page: p,
}) => {
  const { hold, shutter, studio, ghost } = await openStudio(p)
  const first = await photos(p)
  expect(first[0].red).toBe(true)
  const a = (await hold.boundingBox())!
  const b = (await shutter.boundingBox())!
  const preview = () => p.mouse.move(a.x + a.width / 2, a.y + a.height / 2, { steps: 4 })
  const arm = () => p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 })
  await preview()
  await p.mouse.down()
  await expect(studio).toHaveAttribute('data-phase', 'holding')
  await expect(ghost).toHaveCSS('opacity', /^0\.\d+$/)
  await p.mouse.move(a.x + a.width / 2 + 3, a.y + a.height / 2 + 5)
  await p.mouse.up()
  await expect(ghost).toHaveCSS('opacity', '0')
  await preview()
  await p.mouse.down()
  await arm()
  await expect(studio).toHaveAttribute('data-phase', 'armed')
  await expect(hold).toContainText('松开拍摄')
  await expect(ghost).toHaveCSS('opacity', /^0\.\d+$/)
  await preview()
  await p.mouse.up()
  await expect(studio).toHaveAttribute('data-phase', 'idle')
  await expect(ghost).toHaveCSS('opacity', '0')
  expect(await photos(p)).toEqual(first)
  await p.mouse.down()
  await arm()
  await expect(studio).toHaveAttribute('data-phase', 'armed')
  await p.mouse.up()
  await expect(studio).toHaveAttribute('data-phase', 'idle')
  await expect.poll(async () => (await photos(p)).length).toBe(2)
  const saved = await photos(p)
  expect(saved).toHaveLength(2)
  expect(saved).toContainEqual(first[0])
  expect(saved.find((frame) => frame.blue)?.bookId).toBe(first[0].bookId)
  await tap(p, '最近照片')
  await expect(p.locator('.viewer')).toBeVisible()
  await expect(p.locator('.filmstrip button')).toHaveCount(2)
  await tap(p, '对比')
  await expect(p.locator('.reveal img')).toHaveCount(2)
  await tap(p, '返回照片')
  await tap(p, '复拍')
  await expect(button(p, '按住看')).toBeEnabled()
})

test('touch slide to the shutter saves exactly one clean repeat on release', async ({
  page: p,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Continuous touch injection uses Chromium CDP')
  const { hold, shutter, studio, ghost } = await openStudio(p)
  const [first] = await photos(p)
  const start = (await hold.boundingBox())!
  const end = (await shutter.boundingBox())!
  const client = await p.context().newCDPSession(p)
  const x = start.x + start.width / 2
  const y = start.y + start.height / 2
  const dx = end.x + end.width / 2 - x
  const dy = end.y + end.height / 2 - y
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  await expect(studio).toHaveAttribute('data-phase', 'holding')
  for (let step = 1; step <= 6; step++) {
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: x + (dx * step) / 6, y: y + (dy * step) / 6 }],
    })
  }
  await expect(studio).toHaveAttribute('data-phase', 'armed')
  await expect(ghost).toHaveCSS('opacity', /^0\.\d+$/)
  expect(await photos(p)).toEqual([first])
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await client.detach()
  await expect(studio).toHaveAttribute('data-phase', 'idle')
  await expect(ghost).toHaveCSS('opacity', '0')
  await expect.poll(async () => (await photos(p)).length).toBe(2)
  await expect(shutter).toBeEnabled()
  const saved = await photos(p)
  expect(saved).toHaveLength(2)
  expect(saved).toContainEqual(first)
  expect(saved.find((frame) => frame.blue)?.bookId).toBe(first.bookId)
})

test('pointer cancellation, rotation and backgrounding disarm the shutter', async ({ page: p }) => {
  const { hold, shutter, studio } = await openStudio(p)
  const arm = async () => {
    await hold.hover()
    await p.mouse.down()
    const b = (await shutter.boundingBox())!
    await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 5 })
    await expect(studio).toHaveAttribute('data-phase', 'armed')
  }
  await hold.evaluate((el) =>
    el.addEventListener(
      'pointerdown',
      (e) => el.setAttribute('data-pointer', String((e as PointerEvent).pointerId)),
      { once: true },
    ),
  )
  await arm()
  await hold.evaluate((el) =>
    el.dispatchEvent(
      new PointerEvent('pointercancel', {
        pointerId: Number(el.getAttribute('data-pointer')),
        bubbles: true,
      }),
    ),
  )
  await expect(studio).toHaveAttribute('data-phase', 'idle')
  await p.mouse.up()
  await arm()
  await p.setViewportSize({ width: 844, height: 390 })
  await expect(studio).toHaveAttribute('data-phase', 'idle')
  await p.mouse.up()
  await arm()
  await p.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })))
  await expect(studio).toHaveAttribute('data-phase', 'idle')
  await p.mouse.up()
  await p.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })))
  await expect(shutter).toBeEnabled()
  await expect(hold).toBeEnabled()
  await hold.tap()
  await tap(p, '退出复拍')
  await expect(hold).toHaveCount(0)
  await expect(button(p, '复拍')).toBeVisible()
  expect(await photos(p)).toHaveLength(1)
})

test('offline camera reuses the latest or any earlier photo from a restored v1 collection', async ({
  page: p,
  context,
}) => {
  await mockCamera(p)
  await p.goto('./')
  await tap(p, '设置')
  await tap(p, '存储与备份')
  await tap(p, '从备份恢复')
  await setFile(p, '选择备份文件', 'docs/examples/Still-Here-Four-Seasons.zip')
  await tap(p, '确认恢复')
  await expect(p.locator('.in-view img')).toBeVisible()
  await p.waitForFunction(() => !!navigator.serviceWorker.controller)
  await context.setOffline(true)
  await p.goto('./')
  await p.reload()
  await expect(button(p, '拍摄')).toBeEnabled()
  await tap(p, '复拍')
  const recent = p.getByRole('region', { name: '最近' }).getByRole('button', { name: /^复拍 / })
  await expect(recent).toHaveCount(1)
  await expect(recent).toHaveAccessibleName(/2026\.01\.24/)
  await tap(p, '全部')
  const gallery = p.getByRole('dialog', { name: '全部照片' })
  await expect(gallery.getByRole('button', { name: /^复拍 / })).toHaveCount(4)
  await gallery.getByRole('button', { name: /2025\.07\.18/ }).click()
  await expect(gallery).toBeHidden()
  const hold = button(p, '按住看')
  await expect(hold).toBeEnabled()
  await hold.focus()
  await p.keyboard.down('Space')
  await expect(p.locator('.studio-ghost')).toHaveCSS('opacity', /^0\.\d+$/)
  await p.keyboard.up('Space')
  await expect(p.locator('.studio-ghost')).toHaveCSS('opacity', '0')
  expect(await photos(p)).toHaveLength(4)
})
