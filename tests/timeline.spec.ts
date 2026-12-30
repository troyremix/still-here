import { zipSync, strToU8, ZipPassThrough } from 'fflate'
import { button, expect, restore, first, tap, test } from './support'

test('scrub a 100-day portrait sequence, play, compare, edit and archive', async ({ page: p }) => {
  test.setTimeout(140000)
  await p.goto('./#photos')
  const photos = await p.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 210
    c.height = 280
    const ctx = c.getContext('2d')!
    const files = []
    for (let i = 0; i < 100; i++) {
      const color = '#' + (i + 100).toString(16) + '6e46'
      ctx.fillStyle = color
      ctx.fillRect(0, 0, 210, 280)
      ctx.fillStyle = '#fcfcfc'
      ctx.font = '54px sans-serif'
      ctx.fillText(String(i + 1), 24, 106)
      files.push({ color, data: c.toDataURL('image/png').split(',')[1] })
    }
    return files
  })
  const entries: Record<string, Uint8Array> = {}
  const meta = photos.map((photo, i) => {
    const path = 'photos/' + String(i + 1).padStart(5, '0') + '.png'
    const file = Buffer.from(photo.data, 'base64')
    entries[path] = file
    const crc = new ZipPassThrough(path)
    crc.ondata = () => {}
    crc.push(file, true)
    return {
      id: 'f' + i,
      created: i + 1,
      note: '第 ' + (i + 1) + ' 张',
      color: photo.color,
      at: new Date(Date.UTC(2025, 0, i + 1, 10, 30)).toISOString().slice(0, 16),
      path,
      mime: 'image/png',
      bytes: file.length,
      crc: crc.crc,
      adjust: { x: 0, y: 0, zoom: 1, angle: 0 },
    }
  })
  entries['still-here.json'] = strToU8(
    JSON.stringify({
      format: 'still-here',
      version: 1,
      photos: meta,
      book: {
        id: 'demo',
        title: '一百天',
        ratio: 0.75,
        baseId: 'f0',
        created: 1,
        updated: 100,
        look: 'original',
        lookVersion: 1,
        pinned: false,
        archived: false,
        anchors: [],
        memo: '',
        mode: 'full',
        opacity: 35,
        unexported: 0,
      },
    }),
  )
  await restore(p, {
    name: '100.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(zipSync(entries, { level: 0 })),
  })
  const note = p.locator('.frame-note')
  await expect(note).toHaveText('第 100 张')
  const strip = p.locator('.filmstrip button')
  await expect(strip).toHaveCount(100)
  await strip.nth(20).click()
  await expect(note).toHaveText('第 21 张')
  await p.keyboard.press('ArrowRight')
  await expect(note).toHaveText('第 22 张')
  await tap(p, '播放变化')
  await expect(note).not.toHaveText('第 22 张')
  await tap(p, '暂停')
  await tap(p, '对比')
  const wipe = p.getByRole('slider', { name: '滑动对比' })
  await wipe.press('End')
  await expect(wipe).toHaveValue('100')
  const r = (await p.locator('.reveal').boundingBox())!
  expect(r.width / r.height).toBeCloseTo(3 / 4, 2)
  await tap(p, '更换第二张')
  await expect(p.locator('dialog .photo-tile')).toHaveCount(100)
  await p.locator('dialog .photo-tile').first().click()
  await expect(p.locator('.comparison h1')).toHaveText('相隔 99 天')
  await tap(p, '返回照片')
  await strip.last().click()
  await expect(note).toHaveText('第 100 张')
  await tap(p, '照片选项')
  await tap(p, '删除照片')
  await tap(p, '永久删除')
  await expect(note).toHaveText('第 99 张')
  await tap(p, '照片选项')
  await tap(p, '照片信息')
  await p.getByLabel('机位名称').fill('在窗边')
  await tap(p, '完成')
  await expect(p.locator('.sequence-time')).toContainText('在窗边')
  await tap(p, '照片选项')
  await tap(p, '置顶同机位')
  await tap(p, '照片选项')
  await expect(button(p, '取消置顶')).toBeVisible()
  await tap(p, '归档同机位照片')
  await tap(p, '确认归档')
  await expect(p.locator('.gallery-empty')).toBeVisible()
  await tap(p, '相册选项')
  await tap(p, '已归档 99')
  await expect(p.locator('.photo-tile')).toHaveCount(99)
  await p.locator('.photo-tile').first().click()
  await expect(button(p, '复拍')).toHaveCount(0)
  await tap(p, '照片选项')
  await tap(p, '移出归档同机位照片')
  await tap(p, '确认移出归档')
  await expect(p.locator('.gallery-empty')).toBeVisible()
  await tap(p, '返回相册')
  await p.reload()
  await expect(p.locator('.photo-tile')).toHaveCount(99)
  await tap(p, '同机位')
  await expect(p.locator('.photo-tile')).toHaveAccessibleName('同机位 在窗边，共 99 张')
})

test('cancelling a deletion keeps the original, deleting a last photo leaves no empty records', async ({
  page: p,
}) => {
  await first(p)
  await tap(p, '照片选项')
  await tap(p, '删除照片')
  await tap(p, '取消')
  await expect(p.locator('.in-view img')).toBeVisible()
  await tap(p, '照片选项')
  await tap(p, '删除照片')
  await tap(p, '永久删除')
  await expect(p.locator('.gallery-empty')).toBeVisible()
  const counts = await p.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('still-here-local')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    const stores = Array.from(db.objectStoreNames)
    const txn = db.transaction(stores)
    const counts = await Promise.all(
      stores.map(
        (name) =>
          new Promise<number>((resolve) => {
            const q = txn.objectStore(name).count()
            q.onsuccess = () => resolve(q.result)
          }),
      ),
    )
    db.close()
    return counts
  })
  expect(counts.every((v) => v === 0)).toBe(true)
})
