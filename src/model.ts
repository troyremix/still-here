import Dexie, { type EntityTable } from 'dexie'

export type Point = { x: number; y: number }
export interface Adjustment extends Point {
  zoom: number
  angle: number
}
export const neutral: Adjustment = { x: 0, y: 0, zoom: 1, angle: 0 }
export type Look = 'original' | 'dusk'
export type Facing = 'user' | 'environment'
export type GhostMode = 'local' | 'full' | 'none'
export type OverlayStyle = GhostMode | 'outline'
export type OverlayPrefs = { style: OverlayStyle; opacity: number; assist: boolean }
export function overlayPrefs(book?: Book): OverlayPrefs {
  return {
    style: book?.mode === 'full' && book.outline ? 'outline' : (book?.mode ?? 'full'),
    opacity: book?.opacity ?? 35,
    assist: book?.assist ?? true,
  }
}
export interface Book {
  id: string
  title: string
  ratio: number
  created: number
  updated: number
  baseId: string
  anchors: Point[]
  memo: string
  opacity: number
  mode: GhostMode
  outline?: boolean
  assist?: boolean
  look: Look
  lookVersion: 1
  pinned: boolean
  archived: boolean
  exportedAt?: number
  unexported: number
}
export interface Frame {
  id: string
  bookId: string
  // Optional in v1. Resolve only inside this frame’s sequence.
  referenceId?: string
  // Wall time remains stable when a book is opened in another time zone.
  at: string
  created: number
  note: string
  adjust: Adjustment
  color: string
  width: number
  height: number
  facing?: Facing
}
export interface Asset {
  id: string
  original: Blob
  thumb: Blob
}
interface Bytes {
  id: string
  bytes: ArrayBuffer
  mime: string
}
export type Draft = Pick<Asset, 'original'> &
  Pick<Frame, 'at' | 'width' | 'height'> & {
    camera?: boolean
    facing?: Facing
    deviceId?: string
    overlay?: OverlayPrefs
  }
export interface Collection {
  book: Book
  frames: Frame[]
}

export const db = new Dexie('still-here-local') as Dexie & {
  books: EntityTable<Book, 'id'>
  frames: EntityTable<Frame, 'id'>
  originals: EntityTable<Bytes, 'id'>
  thumbs: EntityTable<Bytes, 'id'>
  pending: EntityTable<{ id: string; created: number; assetIds: string[] }, 'id'>
}
db.version(1).stores({
  books: 'id, updated',
  frames: 'id, bookId',
  originals: 'id',
  thumbs: 'id',
  pending: 'id,created',
})

export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))
// Photo import can also run in a non-HTTPS local development tab.
export const uid = () =>
  crypto.randomUUID?.() ??
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, '0')).join('')
export function newBook(title = ''): Book {
  return {
    id: uid(),
    title,
    ratio: 3 / 4,
    created: Date.now(),
    updated: Date.now(),
    baseId: '',
    anchors: [],
    memo: '',
    opacity: 35,
    mode: 'full',
    look: 'original',
    lookVersion: 1,
    pinned: false,
    archived: false,
    unexported: 0,
  }
}

export const pad = (n: number) => String(n).padStart(2, '0')
export function localTime(d = new Date()) {
  return (
    [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-') +
    'T' +
    pad(d.getHours()) +
    ':' +
    pad(d.getMinutes())
  )
}
export function validTime(at: string) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(at) || at.startsWith('0000')) return false
  const time = new Date(at + 'Z')
  return Number.isFinite(time.getTime()) && time.toISOString().slice(0, 16) === at
}
export const dateText = (at: string) => at.slice(0, 10).replaceAll('-', '.')
export const clockText = (at: string) => at.slice(11, 16)
export const dayCount = (a: string, b: string) =>
  Math.round(Math.abs(Date.parse(a.slice(0, 10)) - Date.parse(b.slice(0, 10))) / 86400000)
export function interval(a: string, b: string) {
  const days = dayCount(a, b)
  if (days) return '相隔 ' + days + ' 天'
  const diff = Math.round(Math.abs(Date.parse(a + 'Z') - Date.parse(b + 'Z')) / 60000)
  if (!diff) return '同一分钟'
  return (
    '相隔 ' + (diff >= 60 ? Math.floor(diff / 60) + ' 小时 ' : '') + (diff % 60 ? (diff % 60) + ' 分钟' : '')
  )
}
export const sorted = (frames: Frame[]) =>
  frames.sort((a, b) => a.at.localeCompare(b.at) || a.created - b.created)
export const reference = ({ book, frames }: Collection) =>
  frames.find((f) => f.id === book.baseId) || frames[0]

export async function library(): Promise<Collection[]> {
  return db.transaction('r', db.books, db.frames, async () => {
    const books = await db.books.toArray()
    const byBook = new Map<string, Frame[]>()
    for (const frame of await db.frames.toArray()) {
      let group = byBook.get(frame.bookId)
      if (!group) byBook.set(frame.bookId, (group = []))
      group.push(frame)
    }
    return books
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated - a.updated)
      .map((book) => ({ book, frames: sorted(byBook.get(book.id) ?? []) }))
      .filter((group) => group.frames.length > 0)
  })
}

export async function updateBook(id: string, changes: Partial<Book>) {
  const updated = await db.books.update(id, { ...changes, updated: Date.now() })
  if (!updated) throw new Error('找不到这个机位')
}

// Some WebKit sessions reject Blob/File values in IndexedDB. Store the exact
// binary data instead, with small previews in a separate object store.
export async function encodeAsset({ id, original, thumb }: Asset) {
  return {
    original: { id, bytes: await original.arrayBuffer(), mime: original.type },
    thumb: { id, bytes: await thumb.arrayBuffer(), mime: thumb.type },
  }
}
export async function getImage(id: string, thumbnail = false) {
  const item = await (thumbnail ? db.thumbs : db.originals).get(id)
  if (!item) throw new Error('本机缺少这张照片，请从备份恢复。')
  return new Blob([item.bytes], { type: item.mime })
}

export async function discardPending(id: string) {
  await db.transaction('rw', db.pending, db.originals, db.thumbs, async () => {
    const row = await db.pending.get(id)
    if (row) {
      await db.originals.bulkDelete(row.assetIds)
      await db.thumbs.bulkDelete(row.assetIds)
      await db.pending.delete(id)
    }
  })
}

export async function cleanInterruptedImports() {
  const old = await db.pending
    .where('created')
    .below(Date.now() - 86400000)
    .primaryKeys()
  for (const id of old) await discardPending(id)
}

export async function saveFrame(book: Book, frame: Frame, asset: Asset, mode: 'create' | 'append' | 'edit') {
  const editing = mode === 'edit'
  const data = await encodeAsset(asset)
  await db.transaction('rw', db.books, db.frames, db.originals, db.thumbs, async () => {
    const previous = await db.books.get(book.id)
    if ((editing && !(await db.frames.get(frame.id))) || (!previous && book.baseId))
      throw new Error('照片已变更，请重新打开')
    // Adding a photo must not revert newer edits from a concurrent tab.
    if (previous && mode === 'append' && (previous.archived || previous.ratio !== book.ratio))
      throw new Error('记录已变更，请重新选择照片')
    const source = previous && mode === 'append' ? previous : book
    const current: Book = {
      ...source,
      baseId: source.baseId || frame.id,
      updated: Date.now(),
      unexported: (previous?.unexported || 0) + Number(!editing),
    }
    if (!previous) await db.books.add(current)
    else await db.books.put(current)
    await db.frames.put(frame)
    await db.originals.put(data.original)
    await db.thumbs.put(data.thumb)
  })
}

// Never rewrite an original when changing the presentation or notes.
export async function editPhoto(
  frame: Frame,
  changes: Partial<Pick<Frame, 'at' | 'note' | 'adjust' | 'color'>>,
  group: Partial<Pick<Book, 'title' | 'memo' | 'look'>> = {},
  thumb?: Blob,
) {
  const data = thumb ? { id: frame.id, bytes: await thumb.arrayBuffer(), mime: thumb.type } : undefined
  await db.transaction('rw', db.frames, db.books, db.thumbs, async () => {
    const previous = await db.frames.get(frame.id)
    if (!previous || previous.bookId !== frame.bookId) throw new Error('这张照片已被移除')
    await db.frames.update(frame.id, changes)
    if (data) await db.thumbs.put(data)
    await updateBook(frame.bookId, {
      ...group,
      ...(data && (await db.books.get(frame.bookId))?.baseId === frame.id
        ? { anchors: [], mode: 'full' as const, outline: false }
        : {}),
    })
  })
}

export async function removePhoto(bookId: string, id: string) {
  return db.transaction('rw', db.books, db.frames, db.originals, db.thumbs, async () => {
    const book = await db.books.get(bookId)
    const all = await db.frames.where('bookId').equals(bookId).toArray()
    if (!book || !all.some((f) => f.id === id)) throw new Error('这张照片已被移除')
    const remaining = sorted(all.filter((f) => f.id !== id))
    await db.originals.delete(id)
    await db.thumbs.delete(id)
    await db.frames.delete(id)
    if (!remaining.length) {
      await db.books.delete(bookId)
      return true
    }
    for (const f of remaining)
      if (f.referenceId === id) await db.frames.update(f.id, { referenceId: undefined })
    await updateBook(
      bookId,
      book.baseId === id ? { baseId: remaining[0].id, anchors: [], mode: 'full', outline: false } : {},
    )
    return false
  })
}

export function failure(e: unknown) {
  if (e && typeof e === 'object' && 'name' in e) {
    if (e.name === 'QuotaExceededError') return '本机空间不足，请先导出照片，腾出空间后重试。'
    if (
      [
        'DatabaseClosedError',
        'InvalidStateError',
        'UnknownError',
        'MissingAPIError',
        'SecurityError',
      ].includes(String(e.name))
    )
      return '浏览器暂时无法保存照片。请检查存储权限、可用空间和隐私模式。'
  }
  return e instanceof Error && /[\u3400-\u9fff]/.test(e.message) ? e.message : '操作没有完成，请重试。'
}
export function backupDue(b: Book) {
  return b.unexported >= 10 || (b.unexported > 0 && Date.now() - (b.exportedAt || b.created) > 30 * 86400000)
}
export const safeTitle = (s: string) =>
  s
    .trim()
    .replace(/[\\/:*?"<>|\x00-\x1F]/g, '_')
    .slice(0, 60) || '照旧'
export const fileExt = (file: Blob) =>
  ({
    'image/png': 'png',
    'image/webp': 'webp',
    'image/heic': 'heic',
    'image/heif': 'heif',
    'image/avif': 'avif',
    'image/gif': 'gif',
  })[file.type] || 'jpg'
