import { readFile } from 'node:fs/promises'
import { button, expect, setFile, tap, test, getFile, first } from './support'

test('orientation, EXIF wall time, browser back, editing and byte-exact original', async ({ page: p }) => {
  await p.goto('./?classic=1')
  await setFile(p, '从相册导入', 'tests/fixtures/rotated.jpg')
  await expect(p.getByLabel('拍摄时间')).toHaveValue('2022-09-15T07:12')
  await expect(p.locator('.edit-hint')).toContainText('180 × 240')
  await expect(button(p, '3:4 竖')).toHaveAttribute('aria-pressed', 'true')
  await p.getByLabel('摄影书名称').fill('那条巷子')
  await p.evaluate(() => history.back())
  await expect(p.getByRole('dialog', { name: '放弃这张照片？' })).toBeVisible()
  await tap(p, '继续编辑')
  await expect(p.getByLabel('摄影书名称')).toHaveValue('那条巷子')
  await tap(p, '创建摄影书')
  await tap(p, '编辑照片和笔记')
  await p.getByLabel('这一刻').fill('那时候的街角')
  await tap(p, '对齐微调')
  const edit = p.locator('.edit-image')
  await edit.focus()
  await edit.press('ArrowLeft')
  await expect(button(p, '撤销')).toBeEnabled()
  await tap(p, '恢复原始构图')
  await tap(p, '保存更改')
  await expect(p.locator('.image-note p')).toHaveText('那时候的街角')
  await tap(p, '导出照片')
  const img = p.getByAltText('导出照片预览')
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
})

test('add local marks while shooting, retain them and handle a background interruption', async ({
  page: p,
  browserName,
}) => {
  if (browserName === 'webkit') await p.context().grantPermissions(['camera'])
  await first(p, { portrait: true })
  await tap(p, '再拍一张')
  await tap(p, '局部')
  const mark = p.locator('.mark-points')
  await mark.click({ position: { x: 56, y: 82 } })
  await tap(p, '使用局部残影')
  await expect(p.locator('.viewfinder .target')).toHaveCount(1)
  await p.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(p.locator('.camera-info h2')).toHaveText('相机已暂停')
  expect(await p.locator('video').evaluate((el: HTMLVideoElement) => !el.srcObject)).toBe(true)
  await p.evaluate(() => {
    Reflect.deleteProperty(document, 'hidden')
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(p.locator('.viewfinder .target')).toHaveCount(1)
  await tap(p, '关闭相机')
  await tap(p, '再拍一张')
  await expect(button(p, '局部')).toHaveAttribute('aria-pressed', 'true')
  await expect(p.locator('.viewfinder .target')).toHaveCount(1)
})

test('phone and desktop layouts keep the main actions on screen without horizontal scrolling', async ({
  page: p,
}) => {
  await p.goto('./?classic=1')
  // The app first opens IndexedDB to decide between the cover and the shelf.
  const actions = p.locator('.welcome .start-actions')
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
