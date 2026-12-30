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

export const sample = 'docs/examples/Still-Here-Four-Seasons.zip'
export async function openRestore(p: Page) {
  await tap(p, '相册选项')
  await tap(p, '存储与备份')
  await tap(p, '从备份恢复')
}
export async function restore(p: Page, file: Parameters<typeof setFile>[2] = sample) {
  await p.goto('./#photos')
  await openRestore(p)
  await setFile(p, '选择备份文件', file)
  await tap(p, '确认恢复')
  await expect(p.locator('.in-view img')).toBeVisible({ timeout: 24000 })
}
export async function first(p: Page, path = 'public/images/spring.webp') {
  await p.goto('./#photos')
  await setFile(p, '导入照片', path)
  await expect(p.locator('.in-view img')).toBeVisible()
}
export async function backup(p: Page) {
  await tap(p, '照片选项')
  await p.getByRole('button', { name: /^备份/ }).click()
  const file = await getFile(p, '下载备份')
  await tap(p, '关闭')
  return { ...file, mimeType: 'application/zip' }
}
