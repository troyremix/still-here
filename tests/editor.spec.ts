import { readFile } from 'node:fs/promises'
import { button, expect, restore, tap, test, getFile, first } from './support'

test('orientation, EXIF wall time, browser back, editing and byte-exact original', async ({ page: p }) => {
  await first(p, 'tests/fixtures/rotated.jpg')
  await tap(p, '照片选项')
  await tap(p, '照片信息')
  await expect(p.getByLabel('拍摄时间')).toHaveValue('2022-09-15T07:12')
  await expect(p.locator('.backup-summary')).toContainText('180 × 240')
  await p.getByLabel('机位名称').fill('那条巷子')
  await p.getByLabel('照片描述').fill('那时候的街角')
  await tap(p, '完成')
  await expect(p.locator('.frame-note')).toHaveText('那时候的街角')
  await tap(p, '照片选项')
  await tap(p, '调整构图')
  const box = (await p.locator('.adjust-plane').boundingBox())!
  expect(box.width / box.height).toBeCloseTo(0.75, 2)
  const rotation = p.getByRole('slider', { name: /旋转/ })
  await rotation.press('ArrowRight')
  await expect(button(p, '撤销')).toBeEnabled()
  await tap(p, '撤销')
  await expect(rotation).toHaveValue('0')
  await tap(p, '完成')
  await tap(p, '导出照片')
  const img = p.getByAltText('导出预览')
  await expect(img).toBeVisible()
  const colors = await img.evaluate(async (img: HTMLImageElement) => {
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.naturalWidth
    c.height = img.naturalHeight
    const ctx = c.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    return [
      c.width,
      c.height,
      ...[
        [10, 10],
        [165, 10],
        [10, 220],
        [165, 220],
      ].map(([x, y]) => {
        const [r, g] = ctx.getImageData(x, y, 1, 1).data
        return Number(r > 100) + Number(g > 100) * 2
      }),
    ]
  })
  expect(colors).toEqual([180, 240, 3, 1, 2, 0])
  await tap(p, '原片')
  const saved = await getFile(p, '下载图片')
  expect(saved.buffer.equals(await readFile('tests/fixtures/rotated.jpg'))).toBe(true)
  await tap(p, '关闭')
  await p.goBack()
  await expect(p.locator('.photo-tile')).toHaveCount(1)
})

test('phone and desktop layouts keep the main actions on screen without horizontal scrolling', async ({
  page: p,
}) => {
  await restore(p)
  const actions = p.locator('.viewer-actions')
  await expect(actions).toBeVisible()
  await p.evaluate(() => document.fonts.ready)
  for (const [width, height] of [
    [320, 568],
    [360, 640],
    [375, 667],
    [393, 852],
    [430, 932],
    [667, 375],
    [844, 390],
    [768, 1024],
    [1280, 720],
    [1440, 900],
    [1920, 1080],
  ]) {
    await p.setViewportSize({ width, height })
    const dims = await actions.evaluate((el) => {
      const r = el.getBoundingClientRect()
      return {
        horizontal: document.documentElement.scrollWidth - window.innerWidth,
        under: r.bottom - window.innerHeight,
      }
    })
    expect(dims.horizontal, String(width)).toBeLessThanOrEqual(1)
    expect(dims.under, String(width)).toBeLessThanOrEqual(2)
  }
})

test('single tap hides tools, double tap zooms and up/down gestures show details or return', async ({
  page: p,
}) => {
  await restore(p)
  const surface = p.locator('.lightbox')
  const immersive = p.locator('.viewer.immersive')
  await surface.tap()
  await expect(immersive).toBeVisible()
  await surface.tap()
  await expect(immersive).toHaveCount(0)
  await surface.dblclick()
  await expect(p.locator('.in-view .detail')).toBeVisible()
  await expect(immersive).toBeVisible()
  await surface.dblclick()
  await expect(immersive).toHaveCount(0)
  const drag = async (dy: number) => {
    const r = (await surface.boundingBox())!
    const x = r.x + r.width / 2,
      y = r.y + r.height / 2
    await p.mouse.move(x, y)
    await p.mouse.down()
    await p.mouse.move(x, y + dy, { steps: 5 })
    await p.mouse.up()
  }
  await drag(-100)
  await expect(p.getByRole('dialog', { name: '照片信息' })).toBeVisible()
  await tap(p, '关闭')
  await drag(100)
  await expect(p.locator('.photo-tile')).toHaveCount(4)
})
