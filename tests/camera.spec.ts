import { test, expect, first, tap, button, backup, restore, setFile } from './support'
import { unzipSync, strFromU8 } from 'fflate'

test('a virtual camera releases tracks in Photos and returns directly from the grid', async ({
  page: p,
  browserName,
}) => {
  if (browserName === 'webkit') await p.context().grantPermissions(['camera'])
  await p.goto('./')
  await expect(button(p, '拍摄')).toBeEnabled()
  await tap(p, '构图网格')
  await expect(p.locator('.studio-grid')).toBeVisible()
  const track = await p
    .locator('video')
    .evaluateHandle((v: HTMLVideoElement) => (v.srcObject as MediaStream).getVideoTracks()[0])
  await tap(p, '拍摄')
  await tap(p, '最近照片')
  await expect(p.locator('.in-view img')).toBeVisible()
  await expect.poll(() => track.evaluate((t) => t.readyState)).toBe('ended')
  await expect(p.locator('.studio-grid')).toHaveCount(0)
  await expect(button(p, '对比')).toHaveCount(0)
  await tap(p, '相册')
  await p.locator('.photo-tile').click()
  await tap(p, '复拍')
  await expect(button(p, '按住看')).toBeEnabled()
  await tap(p, '最近照片')
  await tap(p, '返回相机')
  await expect(button(p, '按住看')).toBeEnabled()
  await tap(p, '退出复拍')
  await tap(p, '切换镜头')
  await expect(button(p, '拍摄')).toBeEnabled()
})

test('comparing a repeat uses its actual reference, even after another v1 restore', async ({
  page: p,
  browserName,
}) => {
  if (browserName === 'webkit') await p.context().grantPermissions(['camera'])
  test.setTimeout(110000)
  await restore(p)
  await p.locator('.filmstrip button').nth(1).click()
  await expect(p.locator('.viewer h1')).toHaveText('2025年7月18日')
  await tap(p, '复拍')
  await expect(button(p, '按住看')).toBeEnabled()
  await expect(button(p, '更换参考照片')).toContainText('07.18')
  await tap(p, '拍摄')
  await tap(p, '最近照片')
  await expect(p.locator('.filmstrip button')).toHaveCount(5)
  await tap(p, '对比')
  await expect(button(p, '更换第一张')).toContainText('2025.07.18')
  await tap(p, '返回照片')
  const saved = await backup(p)
  const info = JSON.parse(strFromU8(unzipSync(saved.buffer)['still-here.json']))
  expect(info.photos[4].referenceId).toBe(info.photos[1].id)
  await restore(p, saved)
  await tap(p, '对比')
  await expect(button(p, '更换第一张')).toContainText('2025.07.18')
  await tap(p, '返回照片')
  const copy = JSON.parse(strFromU8(unzipSync((await backup(p)).buffer)['still-here.json']))
  expect(copy.photos[4].referenceId).toBe(copy.photos[1].id)
  expect(copy.photos[1].id).not.toBe(info.photos[1].id)
})

test('compare unrelated portrait and landscape photos, and append by importing from a photo', async ({
  page: p,
}) => {
  await first(p, 'tests/fixtures/rotated.jpg')
  await tap(p, '相册')
  await setFile(p, '导入照片', 'public/images/summer.webp')
  await expect(p.locator('.filmstrip button')).toHaveCount(2)
  await tap(p, '对比')
  await p.locator('dialog .photo-tile:enabled').click()
  await expect(p.locator('.side-by-side img')).toHaveCount(2)
  await tap(p, '返回照片')
  await tap(p, '照片选项')
  await setFile(p, '导入同机位照片', 'public/images/winter.webp')
  await expect(button(p, '同机位 2')).toHaveAttribute('aria-pressed', 'true')
  await tap(p, '全部')
  await expect(p.locator('.filmstrip button')).toHaveCount(3)
  await tap(p, '相册')
  await expect(p.locator('.photo-tile')).toHaveCount(3)
  await tap(p, '同机位')
  await expect(p.locator('.photo-tile')).toHaveCount(1)
})
