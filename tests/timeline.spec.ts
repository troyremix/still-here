import { zipSync, strToU8, ZipPassThrough } from 'fflate'
import { button, expect, setFile, tap, test } from './support'

test('scrub a 100-day portrait book, hold, play, inspect a comparison, manage and archive', async ({
  page: p,
}) => {
  await p.goto('./?classic=1')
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
  await tap(p, '我的摄影书')
  await tap(p, '从备份恢复')
  await setFile(p, '选择备份文件', {
    name: '100.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(zipSync(entries, { level: 0 })),
  })
  await tap(p, '确认恢复')
  const title = p.locator('.page-title h1')
  await expect(title).toHaveText('一百天', { timeout: 20000 })
  const note = p.locator('.image-note p')
  await expect(note).toHaveText('第 100 张')
  await expect(p.locator('.time-scroller .colors i')).toHaveCount(100)
  const scrub = p.getByRole('slider', { name: '时间色带' })
  const track = (await scrub.boundingBox())!
  const y = track.y + 14
  await p.mouse.move(track.x + track.width - 1, y)
  await p.mouse.down()
  await p.mouse.move(track.x + track.width * 0.204, y, { steps: 42 })
  await p.mouse.up()
  await expect(note).toHaveText('第 21 张')
  await scrub.press('ArrowRight')
  await expect(note).toHaveText('第 22 张')
  const picture = p.locator('.album-image')
  await picture.hover()
  await p.mouse.down()
  await expect(note).toHaveText('第 1 张')
  await p.mouse.up()
  await expect(note).toHaveText('第 22 张')
  await tap(p, '播放')
  await expect(note).not.toHaveText('第 22 张')
  await tap(p, '暂停')
  await tap(p, '滑动对比')
  const wipe = p.getByRole('slider', { name: '滑动对比' })
  await wipe.press('End')
  await expect(wipe).toHaveValue('100')
  const r = (await p.locator('.wipe-box').boundingBox())!
  expect(r.width / r.height).toBeCloseTo(3 / 4, 2)
  await tap(p, '关闭')
  await p.locator('.frame-top .text-btn').click()
  await expect(p.locator('dialog .pick')).toHaveCount(100)
  await p.locator('dialog .pick').last().click()
  await expect(note).toHaveText('第 100 张')
  await tap(p, '照片选项')
  await tap(p, '设为复拍基准')
  await tap(p, '确认更换')
  await tap(p, '照片选项')
  await tap(p, '删除这张照片')
  await expect(p.locator('.description')).toContainText('最早')
  await tap(p, '确认删除')
  await expect(note).toHaveText('第 99 张')
  await tap(p, '管理摄影书')
  await p.getByRole('button', { name: /书名与影调/ }).click()
  await p.getByLabel('摄影书名称').fill('在窗边')
  await tap(p, '保存更改')
  await expect(title).toHaveText('在窗边')
  await tap(p, '管理摄影书')
  await tap(p, '置顶')
  await tap(p, '管理摄影书')
  await expect(button(p, '取消置顶')).toBeVisible()
  await tap(p, '归档')
  await tap(p, '已归档')
  await tap(p, '移回书架')
  await p.reload()
  await expect(p.locator('.book-count')).toContainText('99 张照片')
  await tap(p, '管理在窗边')
  await tap(p, '删除摄影书')
  await tap(p, '确认删除')
  await expect(p.locator('.empty')).toBeVisible()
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
