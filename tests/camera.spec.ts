import { test, expect, first, tap, button, backup } from './support'
import { unzipSync, strFromU8 } from 'fflate'

test('real media API with a virtual camera, timer, format and stream teardown', async ({
  page: p,
  browserName,
}) => {
  if (browserName === 'webkit') await p.context().grantPermissions(['camera'])
  await p.goto('./?classic=1')
  await tap(p, '开始拍摄')
  await expect(button(p, '拍摄')).toBeEnabled()
  const track = await p
    .locator('video')
    .evaluateHandle((v: HTMLVideoElement) => (v.srcObject as MediaStream).getVideoTracks()[0])
  await tap(p, '拍摄设置')
  await tap(p, '4:3 横')
  await tap(p, '3 秒')
  await tap(p, '辅助网格')
  await tap(p, '关闭')
  await expect(p.locator('.grid-lines')).toBeVisible()
  await tap(p, '拍摄')
  await expect(p.locator('.countdown')).toHaveText('3')
  await tap(p, '取消倒计时')
  await expect(p.locator('.countdown')).toHaveCount(0)
  await tap(p, '拍摄')
  await expect(p.locator('.edit-image img')).toBeVisible()
  await expect(button(p, '4:3 横')).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => track.evaluate((t) => t.readyState)).toBe('ended')
  await tap(p, '重拍')
  await expect(button(p, '拍摄')).toBeEnabled()
  await expect(p.locator('.camera-status')).toContainText('4:3')
  await tap(p, '切换前后摄像头')
  await expect(button(p, '拍摄')).toBeEnabled()
  await tap(p, '拍摄')
  await tap(p, '创建摄影书')
  await expect(p.locator('.album-image img')).toBeVisible()
})

test('reference and grid stay out of saved photo, local markers and opacity persist', async ({ page: p }) => {
  await p.addInitScript(() => {
    Object.defineProperty(MediaDevices.prototype, 'getUserMedia', {
      value: async () => {
        const c = document.createElement('canvas')
        c.width = 640
        c.height = 480
        const ctx = c.getContext('2d')!
        const stream = c.captureStream(15)
        const track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack
        const timer = setInterval(() => {
          if (!stream.active) {
            clearInterval(timer)
            return
          }
          ctx.fillStyle = '#2372bc'
          ctx.fillRect(0, 0, 640, 480)
          track.requestFrame?.()
        }, 60)
        return stream
      },
    })
  })
  await first(p, { anchors: true })
  await tap(p, '再拍一张')
  const video = p.locator('video')
  await expect(button(p, '拍摄')).toBeEnabled()
  await expect(p.locator('.viewfinder .ghost img')).toBeVisible()
  await expect(p.locator('.target')).toHaveCount(2)
  await expect(button(p, '局部')).toHaveAttribute('aria-pressed', 'true')
  await tap(p, '全图')
  await expect(p.locator('.target')).toHaveCount(0)
  await expect(p.locator('.viewfinder .ghost')).toHaveCSS('opacity', '0.35')
  await p.locator('.viewfinder').hover()
  await p.mouse.down()
  await expect(p.locator('.viewfinder .ghost')).toHaveCSS('opacity', '1')
  await p.mouse.up()
  await tap(p, '关闭')
  await expect(p.locator('.ghost')).toHaveCount(0)
  await tap(p, '全图')
  await p.getByLabel('残影浓度').press('End')
  await expect(p.locator('.ghost')).toHaveCSS('opacity', '0.85')
  await tap(p, '拍摄设置')
  await tap(p, '辅助网格')
  await p.locator('dialog').getByRole('button', { name: '关闭' }).click()
  await expect(p.locator('.grid-lines')).toBeVisible()
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.videoWidth)).toBe(640)
  await tap(p, '拍摄')
  const img = p.locator('.edit-image img')
  await expect(img).toBeVisible()
  const clean = await img.evaluate(async (i: HTMLImageElement) => {
    await i.decode()
    const c = document.createElement('canvas')
    c.width = i.naturalWidth
    c.height = i.naturalHeight
    const ctx = c.getContext('2d')!
    ctx.drawImage(i, 0, 0)
    const data = ctx.getImageData(0, 0, c.width, c.height).data
    const rgb = [35, 114, 188]
    return data.every((n, index) => index % 4 === 3 || Math.abs(n - rgb[index % 4]) < 10)
  })
  expect(clean).toBe(true)
  await tap(p, '留下这张')
  await expect(p.locator('.pair-sheet img')).toBeVisible()
  await tap(p, '关闭')
  await tap(p, '再拍一张')
  await expect(p.getByLabel('残影浓度')).toHaveValue('85')
  const reference = p.locator('.reference-link')
  await expect(reference).toHaveAccessibleName(/窗外的四季\s*基准照\s*·\s*2025\.04\.06/)
  await expect(reference).toHaveAttribute('aria-haspopup', 'dialog')
  await reference.click()
  await tap(p, '上一张')
  await expect(reference).toHaveAccessibleName(/窗外的四季\s*参考照\s*·\s*\d{4}\.\d{2}\.\d{2}/)
  await tap(p, '关闭相机')
  const zip = await backup(p)
  const data = JSON.parse(strFromU8(unzipSync(zip.buffer)['still-here.json']))
  expect(data.book.baseId).toBe(data.photos[0].id)
  expect(data.book.opacity).toBe(85)
})
