import type { Page } from '@playwright/test'
import { strFromU8, unzipSync } from 'fflate'
import { backup, button, expect, tap, test } from './support'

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
  await p.goto('./')
}
test('explicit lens selection is device-local, reused after saving and recoverable after an ID change', async ({
  page: p,
}) => {
  await videoFixture(p)
  await expect(button(p, '拍摄')).toBeEnabled()
  await tap(p, '设置')
  await p.getByLabel('镜头', { exact: true }).selectOption('test-tele')
  await expect(button(p, '拍摄')).toBeEnabled()
  expect(await p.evaluate(() => window.scene.requests.at(-1))).toBe('test-tele')
  await tap(p, '拍摄')
  await tap(p, '最近照片')
  await tap(p, '复拍')
  await expect(button(p, '拍摄')).toBeEnabled()
  expect(await p.evaluate(() => window.scene.requests.slice(-2))).toEqual(['test-tele', 'test-tele'])
  await tap(p, '最近照片')
  await p.evaluate(() => {
    window.scene.missing = true
  })
  await tap(p, '复拍')
  await expect(button(p, '拍摄')).toBeEnabled()
  expect(await p.evaluate(() => window.scene.requests.slice(-2))).toEqual(['test-tele', 'test-wide'])
  await tap(p, '最近照片')
  const { buffer } = await backup(p)
  const manifest = strFromU8(unzipSync(buffer)['still-here.json'])
  expect(manifest).not.toContain('test-tele')
  expect(manifest).not.toContain('deviceId')
  expect(JSON.parse(manifest).photos[0].facing).toBe('environment')
})

test('a muted feed disables capture, ended tracks and page restore have one live camera', async ({
  page: p,
}) => {
  await videoFixture(p)
  await expect(button(p, '拍摄')).toBeEnabled()
  const track = await p
    .locator('video')
    .evaluateHandle((node: HTMLVideoElement) => (node.srcObject as MediaStream).getVideoTracks()[0])
  await track.evaluate((t) => {
    Object.defineProperty(t, 'muted', { configurable: true, value: true })
    t.dispatchEvent(new Event('mute'))
  })
  await expect(button(p, '拍摄')).toBeDisabled()
  await track.evaluate((t) => {
    Reflect.deleteProperty(t, 'muted')
    t.dispatchEvent(new Event('unmute'))
  })
  await expect(button(p, '拍摄')).toBeEnabled()
  await track.evaluate((t) => t.dispatchEvent(new Event('ended')))
  await expect(p.locator('.studio-fallback strong')).toHaveText('相机已暂停')
  expect(await track.evaluate((t) => t.readyState)).toBe('ended')
  await tap(p, '重新开启')
  await expect(button(p, '拍摄')).toBeEnabled()
  await p.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect.poll(() => p.evaluate(() => window.scene.requests.length)).toBe(3)
  await expect(button(p, '拍摄')).toBeEnabled()
})

test('controls stay within portrait and landscape safe areas, and a selected ratio remains fixed', async ({
  page: p,
}) => {
  await videoFixture(p)
  await expect(button(p, '拍摄')).toBeEnabled()
  await p.setViewportSize({ width: 844, height: 390 })
  await expect
    .poll(async () => {
      const box = (await p.locator('.studio-view').boundingBox())!
      return box.width / box.height
    })
    .toBeCloseTo(4 / 3, 2)
  await tap(p, '拍摄')
  await tap(p, '最近照片')
  await tap(p, '复拍')
  await expect(button(p, '按住看')).toBeEnabled()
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
        const r = document.querySelector('.studio-view')!.getBoundingClientRect()
        const errors = []
        for (const node of document.querySelectorAll('.studio-body button,.studio-view')) {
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

test('a one-frame preview can recover twice on the same stream before enabling the shutter', async ({
  page: p,
  browserName,
}) => {
  if (browserName === 'webkit') await p.context().grantPermissions(['camera'])
  await p.goto('./#photos')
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
      if ((state.frames.at(-1) ?? 0) < 2 && document.querySelector('.studio-shutter:enabled'))
        state.readyTooSoon = true
    }).observe(document.body, { attributes: true, childList: true, subtree: true })
    return state
  })
  await tap(p, '返回相机')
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
  await tap(p, '打开相册')
  await expect.poll(() => stats.evaluate((s) => s.bindings[0].active)).toBe(false)
})

test('a temporary zero video size after rotation waits for a fresh frame on the same track', async ({
  page: p,
}) => {
  await videoFixture(p)
  const shutter = button(p, '拍摄')
  const video = p.locator('video')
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
  await expect(p.locator('.studio-fallback')).toContainText('正在恢复取景')
  await expect(p.locator('.studio-fallback')).not.toContainText('允许相机权限')
  await video.evaluate(async (v) => {
    await new Promise((resolve) => setTimeout(resolve, 360))
    Reflect.deleteProperty(v, 'videoWidth')
  })
  await expect(shutter).toBeEnabled({ timeout: 4000 })
  expect(await track.evaluate((t) => t.readyState)).toBe('live')
  expect(await p.evaluate(() => window.scene.requests)).toEqual(['test-wide'])
  await tap(p, '拍摄')
  await expect(p.locator('.studio-last img')).toBeVisible()
})

test('a frozen presentation clock disables capture even on a live track', async ({ page: p }) => {
  await videoFixture(p)
  await expect(button(p, '拍摄')).toBeEnabled()
  const video = p.locator('video')
  await video.evaluate((v) => {
    // Keep the MediaStream running but suppress frame delivery callbacks.
    Object.defineProperty(v, 'requestVideoFrameCallback', { configurable: true, value: () => 2147483647 })
  })
  await expect(button(p, '拍摄')).toBeDisabled()
  await expect(p.locator('.studio-fallback strong')).toHaveText('相机已暂停')
  await expect(p.locator('.studio-last img')).toHaveCount(0)
  await video.evaluate((v) => Reflect.deleteProperty(v, 'requestVideoFrameCallback'))
  await tap(p, '重新开启')
  await expect(button(p, '拍摄')).toBeEnabled()
})
