import { test as base, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

export const test = base.extend<{ errors: string[] }>({
  errors: [
    async ({ page }, use) => {
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(e.message))
      await use(errors)
      expect(errors).toEqual([])
    },
    { auto: true },
  ],
})
export { expect }
export const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true }).first()
export const tap = (p: Page, name: string) => button(p, name).click()
export const setFile = async (
  p: Page,
  label: string,
  file: string | { name: string; mimeType: string; buffer: Buffer },
) => {
  const wait = p.waitForEvent('filechooser')
  await tap(p, label)
  await (await wait).setFiles(file)
}
export const getFile = async (p: Page, label: string) => {
  const wait = p.waitForEvent('download')
  await tap(p, label)
  const file = await wait
  const buffer = await readFile(await file.path())
  return { name: file.suggestedFilename(), buffer }
}
export async function first(
  p: Page,
  { anchors = false, dusk = false, portrait = false, title = '窗外的四季' } = {},
) {
  await p.goto('./?classic=1')
  await setFile(p, '从相册导入', 'public/images/spring.webp')
  await p.getByLabel('摄影书名称').fill(title)
  await p.getByLabel('拍摄时间').fill('2025-04-06T08:12')
  await p.getByLabel('这一刻').fill('第一朵樱花')
  if (portrait) await tap(p, '3:4 竖')
  if (dusk) {
    await tap(p, '晚照')
    await expect(p.locator('.busy')).toHaveCount(0)
  }
  if (anchors) {
    await tap(p, '机位')
    await p.locator('.edit-image').click({ position: { x: 50, y: 80 } })
    await p.locator('.edit-image').click({ position: { x: 190, y: 126 } })
    await expect(p.locator('.target')).toHaveCount(2)
    await p.getByLabel('机位笔记').fill('第二块地砖，手机举到胸口')
  }
  await tap(p, '创建摄影书')
  await expect(p.locator('.album-image img')).toBeVisible()
}
export async function second(p: Page) {
  await setFile(p, '导入照片', 'public/images/autumn.webp')
  await p.getByLabel('拍摄时间').fill('2025-11-16T16:42')
  await p.getByLabel('这一刻').fill('树叶红了')
  await tap(p, '对齐微调')
  await expect(p.locator('.edit-image .ghost img')).toBeVisible()
  const rotation = p.getByRole('slider', { name: /旋转/ })
  await rotation.press('ArrowRight')
  await expect(rotation).toHaveValue('0.1')
  await tap(p, '撤销')
  await expect(rotation).toHaveValue('0')
  await rotation.press('ArrowLeft')
  await tap(p, '留下这张')
  await expect(p.locator('.pair-sheet img')).toBeVisible()
}
export async function backup(p: Page) {
  await tap(p, '管理摄影书')
  await p.getByRole('button', { name: /备份这本摄影书/ }).click()
  const file = await getFile(p, '下载备份')
  await tap(p, '关闭')
  return { ...file, mimeType: 'application/zip' }
}
