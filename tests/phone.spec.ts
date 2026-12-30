import type { Page } from '@playwright/test'
import { strFromU8, unzipSync } from 'fflate'
import { backup, button, expect, setFile, tap, test } from './support'

// Real canvas MediaStreams, controlled frames. No physical camera or private
// images are needed. Device enumeration mimics a dual rear camera phone.
declare global {
  interface Window {
    scene: { x: number; y: number; shade: boolean; missing: boolean; requests: string[]; season?: 'summer' }
  }
}
async function videoFixture(p: Page) {
  await p.addInitScript(() => {
    window.scene = { x: 0, y: 0, shade: false, missing: false, requests: [] }
    Object.defineProperty(MediaDevices.prototype, 'enumerateDevices', {
      value: async () => [
        { kind: 'videoinput', deviceId: 'test-wide', label: '后置广角' },
        { kind: 'videoinput', deviceId: 'test-tele', label: '后置长焦' },
        { kind: 'videoinput', deviceId: 'test-front', label: '前置镜头' },
      ],
    })
    Object.defineProperty(MediaDevices.prototype, 'getUserMedia', {
      value: async (args: { video: { deviceId?: { exact: string }; facingMode?: { ideal: string } } }) => {
        const scene = window.scene
        const deviceId =
          args.video.deviceId?.exact || (args.video.facingMode?.ideal === 'user' ? 'test-front' : 'test-wide')
        scene.requests.push(deviceId)
        if (scene.missing && deviceId === 'test-tele')
          throw new DOMException('Changed camera ID', 'OverconstrainedError')
        const image = new Image()
        image.src = new URL('./images/' + (scene.season ?? 'spring') + '.webp', location.href).href
        await image.decode()
        const c = document.createElement('canvas')
        c.width = 960
        c.height = 720
        const ctx = c.getContext('2d')!
        const stream = c.captureStream(12)
        const track = stream.getVideoTracks()[0]
        Object.defineProperty(track, 'getSettings', {
          value: () => ({
            deviceId,
            facingMode: deviceId === 'test-front' ? 'user' : 'environment',
            width: 960,
            height: 720,
          }),
        })
        const width = (image.naturalHeight * 4) / 3
        const id = setInterval(() => {
          if (track.readyState === 'ended') {
            clearInterval(id)
            return
          }
          ctx.fillStyle = '#827463'
          ctx.fillRect(0, 0, c.width, c.height)
          if (!scene.shade)
            ctx.drawImage(
              image,
              (image.naturalWidth - width) / 2,
              0,
              width,
              image.naturalHeight,
              scene.x,
              scene.y,
              960,
              720,
            )
          // Explicitly publish uniform test frames as well. Some WebKit
          // capture streams coalesce identical canvas updates.
          ;(track as CanvasCaptureMediaStreamTrack).requestFrame?.()
        }, 80)
        return stream
      },
    })
  })
  await p.goto('./?classic=1')
}
async function example(p: Page) {
  await tap(p, '设置')
  await tap(p, '从备份恢复')
  await setFile(p, '选择备份文件', 'docs/examples/Still-Here-Four-Seasons.zip')
  await tap(p, '确认恢复')
  await expect(p.locator('.album-image img')).toBeVisible()
}

test('live markers reject occlusion, re-acquire and drive reversible post-capture alignment', async ({
  page: p,
}) => {
  await videoFixture(p)
  await example(p)
  await tap(p, '再拍一张')
  await expect(p.locator('.guide-marker.matched')).toHaveCount(2)
  await p.evaluate(() => {
    window.scene.shade = true
  })
  // Observe the video itself to distinguish a stalled test source from a bad match.
  await p.waitForFunction(
    () => {
      const v = document.querySelector('video')!
      if (v.readyState < 2) return false
      const ctx = document.createElement('canvas').getContext('2d')!
      ctx.drawImage(v, 0, 0, 32, 24)
      const [r, g, b] = ctx.getImageData(8, 3, 1, 1).data
      return Math.abs(r - 130) + Math.abs(g - 116) + Math.abs(b - 99) < 22
    },
    undefined,
    { timeout: 8000, polling: 150 },
  )
  await expect(p.locator('.live-dot')).toHaveCount(0)
  await p.evaluate(() => {
    Object.assign(window.scene, { shade: false, x: 12, y: 8 })
  })
  await expect(p.locator('.live-dot')).toHaveCount(2)
  await expect(p.locator('.guide-marker.matched')).toHaveCount(0)
  await tap(p, '拍摄设置')
  await tap(p, '参考点跟随')
  await tap(p, '关闭')
  await expect(p.locator('.live-dot')).toHaveCount(0)
  await expect(p.locator('.target')).toHaveCount(2)
  await tap(p, '拍摄')
  await tap(p, '对齐微调')
  const zoom = p.getByRole('slider', { name: /缩放/ })
  const raw = await p.locator('.editable').getAttribute('style')
  await tap(p, '按参考点对齐')
  await expect(p.locator('.align-advice')).toContainText('已按参考点微调')
  expect(Number(await zoom.inputValue())).toBeGreaterThan(1)
  await tap(p, '撤销')
  await expect(p.locator('.editable')).toHaveAttribute('style', raw!)
  await tap(p, '按参考点对齐')
  await expect(p.locator('.align-advice')).toContainText('已按参考点微调')
  await tap(p, '留下这张')
  await expect(p.locator('.frame-top')).toContainText('5 / 5')
  const { buffer } = await backup(p)
  const manifest = strFromU8(unzipSync(buffer)['still-here.json'])
  const data = JSON.parse(manifest)
  expect(data.photos[4].adjust.zoom).toBeGreaterThan(1)
  expect(data.book.assist).toBe(false)
  expect(manifest).not.toContain('test-wide')
})

test('contours are transparent, pressure-free swipe adjusts the overlay and preferences survive a v1 ZIP', async ({
  page: p,
}) => {
  await videoFixture(p)
  await example(p)
  await tap(p, '再拍一张')
  await tap(p, '轮廓')
  const outline = p.locator('.outline-ghost')
  await expect.poll(() => outline.evaluate((el) => Number(getComputedStyle(el).opacity))).toBeGreaterThan(0)
  const fraction = await outline.evaluate((canvas: HTMLCanvasElement) => {
    const { width, height } = canvas
    const data = canvas.getContext('2d')!.getImageData(0, 0, width, height).data
    let shown = 0
    for (let i = 3; i < data.length; i += 4) if (data[i]) shown++
    return shown / (width * height)
  })
  expect(fraction).toBeGreaterThan(0.005)
  expect(fraction).toBeLessThan(0.45)
  const b = (await p.locator('.viewfinder').boundingBox())!
  const x = b.x + b.width / 2,
    y = b.y + b.height / 2
  await p.mouse.move(x, y)
  await p.mouse.down()
  await expect(p.locator('.ghost img')).toBeVisible()
  await p.mouse.move(x, y - 50, { steps: 3 })
  await expect(p.getByLabel('残影浓度')).toHaveValue('60')
  await p.mouse.up()
  await expect(outline).toBeVisible()
  await tap(p, '恢复到 35%')
  await expect(p.getByLabel('残影浓度')).toHaveValue('35')
  await tap(p, '关闭相机')
  const zip = await backup(p)
  const data = JSON.parse(strFromU8(unzipSync(zip.buffer)['still-here.json']))
  expect(data.version).toEqual(1)
  expect(data.book.mode).toBe('full')
  expect(data.book.outline).toBe(true)
  await tap(p, '回到书架')
  await tap(p, '从备份恢复')
  await setFile(p, '选择备份文件', zip)
  await tap(p, '确认恢复')
  await tap(p, '再拍一张')
  await expect(button(p, '轮廓')).toHaveAttribute('aria-pressed', 'true')
  await expect(outline).toBeVisible()
})

test('explicit lens selection is device-local, reused after saving and recoverable after an ID change', async ({
  page: p,
}) => {
  await videoFixture(p)
  await tap(p, '开始拍摄')
  await expect(button(p, '拍摄')).toBeEnabled()
  await tap(p, '拍摄设置')
  await p.locator('button.camera-detail').click()
  await p.getByRole('button', { name: /后置长焦/ }).click()
  await expect(button(p, '拍摄')).toBeEnabled()
  expect(await p.evaluate(() => window.scene.requests.at(-1))).toBe('test-tele')
  await tap(p, '拍摄')
  await tap(p, '创建摄影书')
  await tap(p, '再拍一张')
  await expect(button(p, '拍摄')).toBeEnabled()
  expect(await p.evaluate(() => window.scene.requests.slice(-2))).toEqual(['test-tele', 'test-tele'])
  await tap(p, '关闭相机')
  await p.evaluate(() => {
    window.scene.missing = true
  })
  await tap(p, '再拍一张')
  await expect(button(p, '拍摄')).toBeEnabled()
  await expect(p.locator('.camera-status')).toContainText('镜头已切换')
  expect(await p.evaluate(() => window.scene.requests.slice(-2))).toEqual(['test-tele', 'test-wide'])
  await tap(p, '关闭相机')
  const { buffer } = await backup(p)
  const manifest = strFromU8(unzipSync(buffer)['still-here.json'])
  expect(manifest).not.toContain('test-tele')
  expect(manifest).not.toContain('deviceId')
  expect(JSON.parse(manifest).photos[0].facing).toBe('environment')
})

test('a muted feed cannot finish a countdown, ended tracks and page restore have one live camera', async ({
  page: p,
}) => {
  await videoFixture(p)
  await tap(p, '开始拍摄')
  await expect(button(p, '拍摄')).toBeEnabled()
  await tap(p, '拍摄设置')
  await tap(p, '3 秒')
  await tap(p, '关闭')
  await tap(p, '拍摄')
  await expect(p.locator('.countdown')).toBeVisible()
  const track = await p
    .locator('video')
    .evaluateHandle((node: HTMLVideoElement) => (node.srcObject as MediaStream).getVideoTracks()[0])
  await track.evaluate((t) => {
    Object.defineProperty(t, 'muted', { configurable: true, value: true })
    t.dispatchEvent(new Event('mute'))
  })
  await expect(p.locator('.countdown')).toHaveCount(0)
  await expect(button(p, '拍摄')).toBeDisabled()
  await track.evaluate((t) => {
    Reflect.deleteProperty(t, 'muted')
    t.dispatchEvent(new Event('unmute'))
  })
  await expect(button(p, '拍摄')).toBeEnabled()
  await track.evaluate((t) => t.dispatchEvent(new Event('ended')))
  await expect(p.locator('.camera-info h2')).toHaveText('相机已暂停')
  expect(await track.evaluate((t) => t.readyState)).toBe('ended')
  await tap(p, '重新开启相机')
  await expect(button(p, '拍摄')).toBeEnabled()
  await p.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect.poll(() => p.evaluate(() => window.scene.requests.length)).toBe(3)
  await expect(button(p, '拍摄')).toBeEnabled()
  await expect(p.locator('.countdown')).toHaveCount(0)
})

test('controls stay within portrait and landscape safe areas, and a selected ratio remains fixed', async ({
  page: p,
}) => {
  await videoFixture(p)
  await tap(p, '开始拍摄')
  await expect(button(p, '拍摄')).toBeEnabled()
  await p.setViewportSize({ width: 844, height: 390 })
  await expect(button(p, '4:3 横幅')).toHaveAttribute('aria-pressed', 'true')
  await tap(p, '3:4 竖幅')
  await p.setViewportSize({ width: 390, height: 844 })
  await p.setViewportSize({ width: 844, height: 390 })
  await expect(button(p, '3:4 竖幅')).toHaveAttribute('aria-pressed', 'true')
  await tap(p, '关闭相机')
  await example(p)
  await tap(p, '再拍一张')
  await expect(p.locator('.viewfinder .target')).toHaveCount(2)
  for (const [width, height, top, bottom, side] of [
    [320, 568, 0, 0, 0],
    [375, 635, 0, 0, 0],
    [393, 852, 59, 34, 0],
    [430, 932, 59, 34, 0],
    [568, 255, 0, 0, 0],
    [667, 320, 0, 0, 0],
    [844, 390, 0, 21, 47],
    [852, 393, 0, 21, 59],
    [932, 430, 0, 21, 59],
  ]) {
    await p.setViewportSize({ width, height })
    const results = await p.evaluate(
      ({ top, bottom, side }) => {
        for (const [name, value] of Object.entries({ top, bottom, left: side, right: side })) {
          document.documentElement.style.setProperty('--safe-' + name, value + 'px')
        }
        const r = document.querySelector('.viewfinder')!.getBoundingClientRect()
        const errors = []
        for (const node of document.querySelectorAll('.camera-body button,.camera-body input,.viewfinder')) {
          const b = node.getBoundingClientRect()
          if (!b.height || !b.width) continue
          if (
            b.left < side - 1 ||
            b.right > innerWidth - side + 1 ||
            b.top < top - 1 ||
            b.bottom > innerHeight - bottom + 1 ||
            b.width < 43.5 ||
            b.height < 43.5
          ) {
            errors.push([node.outerHTML.slice(0, 84), b.toJSON()])
          }
        }
        return {
          errors,
          ratio: r.width / r.height,
          offset: document.documentElement.scrollWidth - innerWidth,
        }
      },
      { top, bottom, side },
    )
    expect(results.errors, String(width)).toEqual([])
    expect(results.offset, String(width)).toBeLessThanOrEqual(1)
    expect(results.ratio).toBeCloseTo(4 / 3, 2)
  }
})

test('marking loupe lets a finger move, cancel or remove an anchor without editing the image', async ({
  page: p,
}) => {
  await videoFixture(p)
  await setFile(p, '从相册导入', 'public/images/spring.webp')
  await tap(p, '选参考点')
  const box = (await p.locator('.point-layer').boundingBox())!
  await p.touchscreen.tap(box.x + 6, box.y + 70)
  await expect(p.locator('.point-tip')).toContainText('靠边')
  await tap(p, '清除标记')
  await expect(p.locator('.point-tip')).toHaveCount(0)
  const x = box.x + 70,
    y = box.y + 110
  await p.mouse.move(x, y)
  await p.mouse.down()
  await expect(p.locator('.focus-glass')).toBeVisible()
  await p.mouse.move(x + 33, y + 10, { steps: 4 })
  await p.mouse.up()
  await expect(p.locator('.focus-glass')).toBeHidden()
  const marker = p.locator('.point-layer .target')
  await expect(marker).toHaveCount(1)
  const first = (await marker.boundingBox())!
  expect(first.x + first.width / 2).toBeCloseTo(x + 33, 0)
  await p.mouse.down()
  await p.mouse.move(x + 12, y + 15, { steps: 4 })
  await p.mouse.up()
  await expect(marker).toHaveCount(1)
  await p.mouse.click(x + 12, y + 15)
  await expect(marker).toHaveCount(0)
  await p
    .locator('.point-layer')
    .evaluate((el) =>
      el.addEventListener(
        'pointerdown',
        (event) => el.setAttribute('data-interaction', String((event as PointerEvent).pointerId)),
        { once: true },
      ),
    )
  await p.mouse.move(x, y)
  await p.mouse.down()
  await p.locator('.point-layer').evaluate((el) =>
    el.dispatchEvent(
      new PointerEvent('pointercancel', {
        pointerId: Number(el.getAttribute('data-interaction')),
        bubbles: true,
      }),
    ),
  )
  await expect(p.locator('.focus-glass')).toBeHidden()
  await p.mouse.up()
  await expect(marker).toHaveCount(0)
  await p.locator('.point-layer').focus()
  await p.keyboard.press('Enter')
  await p.keyboard.press('Enter')
  await expect(marker).toHaveCount(2)
})

test('a one-frame preview can recover twice on the same stream before enabling the shutter', async ({
  page: p,
  browserName,
}) => {
  if (browserName === 'webkit') await p.context().grantPermissions(['camera'])
  await p.goto('./?classic=1')
  const stats = await p.evaluateHandle(() => {
    const state = { bindings: [] as MediaStream[], frames: [] as number[], opens: 0, readyTooSoon: false }
    const open = MediaDevices.prototype.getUserMedia
    MediaDevices.prototype.getUserMedia = function (constraints) {
      state.opens++
      return open.call(this, constraints)
    }
    const source = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'srcObject')!
    Object.defineProperty(HTMLMediaElement.prototype, 'srcObject', {
      ...source,
      set(stream: MediaStream | null) {
        if (stream) {
          state.bindings.push(stream)
          state.frames.push(0)
        }
        source.set!.call(this, stream)
      },
    })
    const request = HTMLVideoElement.prototype.requestVideoFrameCallback
    HTMLVideoElement.prototype.requestVideoFrameCallback = function (callback) {
      // Deliver just one real presentation on both the original and first
      // recovery binding. The virtual camera and its playback clock stay live.
      const index = state.bindings.length - 1
      if (index < 2 && state.frames[index] === 1) return 2147483647
      return request.call(this, (now, metadata) => {
        state.frames[index]++
        callback(now, metadata)
      })
    }
    new MutationObserver(() => {
      if ((state.frames.at(-1) ?? 0) < 2 && document.querySelector('.shutter:enabled'))
        state.readyTooSoon = true
    }).observe(document.body, { attributes: true, childList: true, subtree: true })
    return state
  })
  await tap(p, '开始拍摄')
  await expect(button(p, '拍摄')).toBeEnabled()
  const result = await stats.evaluate((s) => ({
    opens: s.opens,
    sameStream: s.bindings.every((v) => v === s.bindings[0]),
    frames: s.frames,
    readyTooSoon: s.readyTooSoon,
  }))
  expect(result.opens).toBe(1)
  expect(result.sameStream).toBe(true)
  expect(result.readyTooSoon).toBe(false)
  expect(result.frames.slice(0, 2)).toEqual([1, 1])
  expect(result.frames).toHaveLength(3)
  expect(result.frames[2]).toBeGreaterThanOrEqual(2)
  await tap(p, '关闭相机')
  await expect.poll(() => stats.evaluate((s) => s.bindings[0].active)).toBe(false)
})

test('a temporary zero video size after rotation waits for a fresh frame on the same track', async ({
  page: p,
}) => {
  await videoFixture(p)
  await tap(p, '开始拍摄')
  const shutter = button(p, '拍摄')
  const video = p.locator('.viewfinder video')
  await expect(shutter).toBeEnabled()
  const track = await video.evaluateHandle(
    (v: HTMLVideoElement) => (v.srcObject as MediaStream).getVideoTracks()[0],
  )
  await video.evaluate((v: HTMLVideoElement) => {
    // Model a slow format switch. The media element temporarily loses its
    // dimensions without another playing, resize or unmute notification.
    Object.defineProperty(v, 'videoWidth', { configurable: true, value: 0 })
    v.dispatchEvent(new Event('resize'))
  })
  await expect(shutter).toBeDisabled()
  await expect(p.locator('.camera-info')).toContainText('正在恢复取景')
  await expect(p.locator('.camera-info')).not.toContainText('允许相机权限')
  await video.evaluate(async (v) => {
    await new Promise((resolve) => setTimeout(resolve, 360))
    Reflect.deleteProperty(v, 'videoWidth')
  })
  await expect(shutter).toBeEnabled({ timeout: 4000 })
  expect(await track.evaluate((t) => t.readyState)).toBe('live')
  expect(await p.evaluate(() => window.scene.requests)).toEqual(['test-wide'])
  await tap(p, '拍摄')
  await expect(p.locator('.edit-image img')).toBeVisible()
})

test('a frozen presentation clock drops the live guidance and cancels timed capture even on a live track', async ({
  page: p,
}) => {
  await videoFixture(p)
  await example(p)
  await tap(p, '再拍一张')
  await expect(p.locator('.guide-marker.matched')).toHaveCount(2)
  await tap(p, '拍摄设置')
  await tap(p, '3 秒')
  await tap(p, '关闭')
  await tap(p, '拍摄')
  await expect(p.locator('.countdown')).toBeVisible()
  const video = p.locator('.viewfinder video')
  await video.evaluate((v) => {
    // Keep the MediaStream running but suppress frame delivery callbacks.
    Object.defineProperty(v, 'requestVideoFrameCallback', { configurable: true, value: () => 2147483647 })
  })
  await expect(p.locator('.live-dot')).toHaveCount(0)
  await expect(button(p, '拍摄')).toBeDisabled()
  await expect(p.locator('.countdown')).toHaveCount(0)
  await expect(p.locator('.camera-info h2')).toHaveText('相机已暂停')
  await expect(p.locator('.edit-image')).toHaveCount(0)
  await video.evaluate((v) => Reflect.deleteProperty(v, 'requestVideoFrameCallback'))
  await tap(p, '重新开启相机')
  await expect(p.locator('.guide-marker.matched')).toHaveCount(2)
  await expect(button(p, '拍摄')).toBeEnabled()
})

test('a summer scene offset from a spring reference offers a small reversible crop', async ({ page: p }) => {
  await videoFixture(p)
  await example(p)
  await p.evaluate(() => {
    Object.assign(window.scene, { season: 'summer', x: 12, y: 8 })
  })
  await tap(p, '再拍一张')
  await expect(p.locator('.live-dot')).toHaveCount(2)
  await tap(p, '拍摄')
  await tap(p, '对齐微调')
  await tap(p, '按参考点对齐')
  await expect(p.locator('.align-advice')).toContainText('已按参考点微调')
  const zoom = p.getByRole('slider', { name: /缩放/ })
  expect(+(await zoom.inputValue())).toBeGreaterThan(1)
  expect(+(await zoom.inputValue())).toBeLessThan(1.04)
  await tap(p, '撤销')
  await expect(zoom).toHaveValue('1')
})
