import { ZipPassThrough, Zip, strToU8 } from 'fflate'
import {
  type Book,
  type Frame,
  type Collection,
  db,
  encodeAsset,
  discardPending,
  fileExt,
  safeTitle,
  uid,
  validTime,
} from './model'
import { asset, readDraft, thumbnail } from './imaging'

type Item = Frame & { path: string; mime: string; bytes: number; crc: number }
type Archive = { format: 'still-here'; version: 1; book: Book; photos: Item[] }
type Progress = (n: number, total: number) => void
const maxPhoto = 100 * 1024 * 1024

// JPEG and HEIC are already compressed. Store them as-is, one blob at a time.
export async function makeArchive({ book, frames }: Collection, progress: Progress, signal?: AbortSignal) {
  if (!frames.length || frames.length > 50000) throw new Error('单个备份支持 1 至 50000 张照片。')
  const parts: Blob[] = []
  let totalSize = 0
  let fault: Error | undefined
  const zip = new Zip((err, chunk) => {
    if (err) fault = err
    else {
      totalSize += chunk.byteLength
      parts.push(new Blob([chunk]))
    }
  })
  const data: Archive = { format: 'still-here', version: 1, book, photos: [] }
  for (const [i, frame] of frames.entries()) {
    signal?.throwIfAborted()
    const { original } = await asset(frame.id)
    if (totalSize + original.size >= 2 ** 32) throw new Error('已超过单个 ZIP 的 4 GB 上限。请单独导出原片。')
    const path = 'photos/' + String(i + 1).padStart(5, '0') + '.' + fileExt(original)
    const entry = new ZipPassThrough(path)
    zip.add(entry)
    const bytes = await original.arrayBuffer()
    entry.push(new Uint8Array(bytes), true)
    data.photos.push({ ...frame, path, mime: original.type, bytes: original.size, crc: entry.crc })
    if (fault) throw fault
    progress(i + 1, frames.length)
  }
  const manifest = new ZipPassThrough('still-here.json')
  zip.add(manifest)
  const json = strToU8(JSON.stringify(data))
  if (json.length > 32 * 1024 * 1024) throw new Error('照片信息超出备份容量，请单独导出原片。')
  manifest.push(json, true)
  zip.end()
  if (totalSize >= 2 ** 32) throw new Error('已超过单个 ZIP 的 4 GB 上限。请单独导出原片。')
  if (fault) throw fault
  return new File(parts, safeTitle(book.title) + '-照旧备份.zip', { type: 'application/zip' })
}

function check(ok: unknown): asserts ok {
  if (!ok) throw new Error('备份不完整或格式不受支持，请选择由「照旧」导出的 ZIP 文件。')
}
function validate(data: Archive) {
  check(data?.format === 'still-here' && data.version === 1)
  const { book: b, photos } = data
  check(Array.isArray(photos) && photos.length > 0 && photos.length <= 50000)
  check(
    b &&
      typeof b.title === 'string' &&
      b.title.trim() &&
      b.title.length <= 80 &&
      typeof b.memo === 'string' &&
      b.memo.length <= 300,
  )
  check([3 / 4, 4 / 3].includes(b.ratio) && b.lookVersion === 1 && ['original', 'dusk'].includes(b.look))
  check(typeof b.archived === 'boolean' && typeof b.pinned === 'boolean' && Number.isFinite(b.created))
  check(
    Array.isArray(b.anchors) &&
      b.anchors.length <= 2 &&
      b.anchors.every((p) => p && [p.x, p.y].every((v) => Number.isFinite(v) && v >= 0 && v <= 1)),
  )
  check(
    ['none', 'full', 'local'].includes(b.mode) &&
      Number.isFinite(b.opacity) &&
      b.opacity >= 0 &&
      b.opacity <= 85,
  )
  check(
    (b.outline === undefined || typeof b.outline === 'boolean') &&
      (b.assist === undefined || typeof b.assist === 'boolean'),
  )
  const ids = new Set<string>(),
    paths = new Set<string>()
  for (const f of photos) {
    check(f && typeof f.id === 'string' && !ids.has(f.id) && typeof f.path === 'string' && !paths.has(f.path))
    check(typeof f.color === 'string' && /^#[0-9a-f]{6}$/i.test(f.color))
    check(typeof f.note === 'string' && f.note.length <= 500 && Number.isFinite(f.created))
    check(typeof f.at === 'string' && validTime(f.at))
    check(!f.facing || ['environment', 'user'].includes(f.facing))
    const p = f.adjust
    check(
      p &&
        [p.x, p.y, p.angle, p.zoom].every(Number.isFinite) &&
        Math.abs(p.x) <= 0.5 &&
        Math.abs(p.y) <= 0.5 &&
        Math.abs(p.angle) <= 45 &&
        p.zoom >= 1 &&
        p.zoom <= 4,
    )
    check(typeof f.mime === 'string' && Number.isInteger(f.crc) && f.path.startsWith('photos/'))
    ids.add(f.id)
    paths.add(f.path)
  }
  check(ids.has(b.baseId))
}

// Our own ZIPs contain only uncompressed files. Use the central directory
// to read a single photo slice on demand, even for a large backup. Never
// search a photo's arbitrary bytes for a "next file" signature.
async function parts(file: Blob) {
  const entries = new Map<string, { offset: number; size: number; crc: number }>()
  check(file.size >= 22 && file.size < 2 ** 32)
  const end = new DataView(await file.slice(-22).arrayBuffer())
  check(end.getUint32(0, true) === 0x06054b50 && end.getUint16(20, true) === 0)
  const count = end.getUint16(10, true)
  const length = end.getUint32(12, true)
  const start = end.getUint32(16, true)
  check(count >= 2 && count <= 50001 && length <= 8 * 1024 * 1024 && start + length === file.size - 22)
  const directory = new DataView(await file.slice(start, start + length).arrayBuffer())
  const decoder = new TextDecoder()
  let pos = 0
  for (let i = 0; i < count; i++) {
    check(directory.getUint32(pos, true) === 0x02014b50)
    const flags = directory.getUint16(pos + 8, true)
    const method = directory.getUint16(pos + 10, true)
    const crc = directory.getInt32(pos + 16, true)
    const size = directory.getUint32(pos + 20, true)
    const offset = directory.getUint32(pos + 42, true)
    const nameSize = directory.getUint16(pos + 28, true)
    check(method === 0 && !(flags & 1) && size === directory.getUint32(pos + 24, true))
    check(offset + 30 + size <= start && nameSize < 64)
    const name = decoder.decode(new Uint8Array(directory.buffer, pos + 46, nameSize))
    check(name === 'still-here.json' || /^photos\/\d+\.[a-z0-9]+$/.test(name))
    check(size <= (name === 'still-here.json' ? 32 * 1024 * 1024 : maxPhoto) && !entries.has(name))
    entries.set(name, { offset, size, crc })
    pos += 46 + nameSize + directory.getUint16(pos + 30, true) + directory.getUint16(pos + 32, true)
  }
  check(pos === length)
  async function read(name: string) {
    const entry = entries.get(name)
    check(entry)
    const { offset, size, crc } = entry
    const header = new DataView(await file.slice(offset, offset + 30 + name.length).arrayBuffer())
    check(header.getUint32(0, true) === 0x04034b50 && header.getUint16(8, true) === 0)
    check(
      header.getUint16(26, true) === name.length &&
        decoder.decode(new Uint8Array(header.buffer, 30)) === name,
    )
    const data = offset + 30 + name.length + header.getUint16(28, true)
    check(data + size <= start)
    const blob = file.slice(data, data + size)
    const verifier = new ZipPassThrough(name)
    verifier.ondata = () => {}
    verifier.push(new Uint8Array(await blob.arrayBuffer()), true)
    check(verifier.crc === crc)
    return { file: blob, crc }
  }
  return { count, read }
}

// Stage binary data incrementally to bound memory. The book and its frame
// records only become visible together, after every photo decodes.
export async function restore(file: File, progress: Progress) {
  let data: Archive
  let files: Awaited<ReturnType<typeof parts>>
  try {
    files = await parts(file)
    const manifest = await files.read('still-here.json')
    data = JSON.parse(await manifest.file.text())
    validate(data)
    check(files.count === data.photos.length + 1)
  } catch {
    throw new Error('无法读取这份备份，请选择「照旧」导出的完整 ZIP 文件。')
  }
  const b = data.book
  const exists = await db.books.filter((book) => book.title === b.title).count()
  const id = uid()
  const book: Book = {
    id,
    title: exists ? b.title.slice(0, 28) + ' · 恢复' : b.title,
    ratio: b.ratio,
    created: b.created,
    updated: Date.now(),
    baseId: '',
    memo: b.memo,
    anchors: b.anchors,
    look: b.look,
    lookVersion: 1,
    mode: b.mode,
    opacity: b.opacity,
    outline: b.outline,
    assist: b.assist,
    pinned: b.pinned,
    archived: false,
    unexported: 0,
    exportedAt: Date.now(),
  }
  const frames: Frame[] = []
  const assetIds = data.photos.map(() => uid())
  const remap = new Map(data.photos.map((f, i) => [f.id, assetIds[i]]))
  await db.pending.add({ id, assetIds, created: Date.now() })
  try {
    for (const [i, f] of data.photos.entries()) {
      const part = await files.read(f.path)
      check(part && part.file.size === f.bytes && part.crc === f.crc)
      const original = part.file.slice(0, part.file.size, f.mime)
      const { width, height } = await readDraft(original, f.at)
      const { thumb } = await thumbnail(original, book.ratio, f.adjust)
      const frameId = assetIds[i]
      if (b.baseId === f.id) book.baseId = frameId
      frames.push({
        id: frameId,
        bookId: id,
        referenceId: f.referenceId && f.referenceId !== f.id ? remap.get(f.referenceId) : undefined,
        width,
        height,
        adjust: f.adjust,
        note: f.note,
        at: f.at,
        created: f.created,
        color: f.color,
        facing: f.facing,
      })
      const binary = await encodeAsset({ id: frameId, original, thumb })
      await db.transaction('rw', db.originals, db.thumbs, async () => {
        await db.originals.add(binary.original)
        await db.thumbs.add(binary.thumb)
      })
      progress(i + 1, data.photos.length)
    }
    await db.transaction('rw', db.books, db.frames, db.pending, async () => {
      await db.books.add(book)
      await db.frames.bulkAdd(frames)
      await db.pending.delete(id)
    })
    return book
  } catch (error) {
    await discardPending(id).catch(() => {})
    throw error
  }
}
