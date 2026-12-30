import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Archive, ArchiveRestore, Crop, FileArchive, ImagePlus, Info, Pin, Trash2, Undo2 } from 'lucide-react'
import {
  clamp,
  editPhoto,
  failure,
  getImage,
  neutral,
  removePhoto,
  updateBook,
  validTime,
  type Point,
  type Book,
} from './model'
import { rememberCamera } from './cameraStream'
import { clearPreviews, thumbnail } from './imaging'
import { imagePlacement, pinch } from './geometry'
import { counterpart, label, placeName, usePhotos, type Photo } from './photos'
import { ErrorLine, Picture, Sheet, useObjectURL } from './ui'
import { ExportSheet } from './Storage'

export type Tool = 'menu' | 'share' | 'info' | 'archive' | 'delete' | 'crop'

export function PhotoActions({
  photo,
  tool,
  open,
  afterDelete,
}: {
  photo: Photo
  tool: Tool
  open: (value?: Tool) => void
  afterDelete: () => void
}) {
  const app = usePhotos()
  const { frame, group } = photo
  const { book, frames } = group
  const [at, time] = useState(frame.at)
  const [note, write] = useState(frame.note)
  const [title, name] = useState(placeName(group))
  const [memo, setMemo] = useState(book.memo)
  const [original, setOriginal] = useState(false)
  const [error, report] = useState('')
  const [busy, lock] = useState(false)
  const close = () => open()
  const same = frames.length > 1
  const archive = book.archived ? '移出归档' : '归档'
  const titles = {
    menu: '照片选项',
    info: '照片信息',
    delete: '删除这张照片？',
    archive: archive + (same ? '同机位的照片？' : '这张照片？'),
    share: '导出照片',
    crop: '调整构图',
  }
  async function run(action: () => Promise<unknown>, done?: () => void) {
    if (busy) return
    report('')
    lock(true)
    try {
      await action()
      close()
      done?.()
    } catch (e) {
      report(failure(e))
    } finally {
      lock(false)
    }
  }
  if (tool === 'share') return <ExportSheet photo={photo} close={close} />
  if (tool === 'crop') return <Adjust photo={photo} close={close} />
  return (
    <Sheet key={tool} title={titles[tool]} className="photo-options" close={close} locked={busy}>
      {tool === 'menu' && (
        <>
          <button className="action" onClick={() => open('info')}>
            <Info />
            照片信息
          </button>
          <button className="action" onClick={() => open('crop')}>
            <Crop />
            调整构图
          </button>
          {!book.archived && (
            <button
              className="action"
              onClick={() => {
                close()
                app.add(group)
              }}
            >
              <ImagePlus />
              导入同机位照片
            </button>
          )}
          {same && !book.archived && (
            <button
              className="action"
              disabled={busy}
              onClick={() => run(() => updateBook(book.id, { pinned: !book.pinned }))}
            >
              <Pin />
              {book.pinned ? '取消置顶' : '置顶同机位'}
            </button>
          )}
          <button
            className="action"
            onClick={() => {
              close()
              app.storage(group)
            }}
          >
            <FileArchive />
            {same ? '备份同机位照片' : '备份照片'}
          </button>
          <button className="action" onClick={() => open('archive')}>
            {book.archived ? <ArchiveRestore /> : <Archive />}
            {archive}
            {same ? '同机位照片' : '照片'}
          </button>
          <button className="action danger" onClick={() => open('delete')}>
            <Trash2 />
            删除照片
          </button>
        </>
      )}
      {tool === 'info' && (
        <>
          <div className="backup-summary">
            <Picture frame={frame} look={book.look} small />
            <div>
              {frame.width} × {frame.height}
              <small>{frames.length} 张同机位照片</small>
            </div>
          </div>
          <label className="edit-field">
            拍摄时间
            <input type="datetime-local" value={at} onChange={(e) => time(e.target.value)} />
          </label>
          <label className="edit-field">
            照片描述
            <textarea
              value={note}
              maxLength={500}
              onChange={(e) => write(e.target.value)}
              placeholder="写下这一刻"
              rows={2}
            />
          </label>
          <label className="edit-field">
            机位名称
            <input value={title} onChange={(e) => name(e.target.value)} maxLength={80} placeholder="可选" />
          </label>
          <label className="edit-field">
            机位笔记
            <textarea
              value={memo}
              maxLength={300}
              onChange={(e) => setMemo(e.target.value)}
              placeholder="站在哪里，镜头有多高"
              rows={2}
            />
          </label>
          {book.look === 'dusk' && (
            <label className="action">
              <input type="checkbox" checked={original} onChange={(e) => setOriginal(e.target.checked)} />
              同机位照片恢复原色
            </label>
          )}
          <button
            className="porcelain full"
            disabled={!validTime(at) || busy}
            onClick={() => {
              const changes: Partial<Book> = {}
              if (title.trim() !== placeName(group))
                changes.title = title.trim() || label(frames[0]).replace(' ', ' · ')
              if (memo !== book.memo) changes.memo = memo.trim()
              if (original) changes.look = 'original'
              void run(() => editPhoto(frame, { note: note.trim(), at }, changes))
            }}
          >
            完成
          </button>
        </>
      )}
      {tool === 'archive' && (
        <>
          <p>
            {same ? '这个机位的 ' + frames.length + ' 张照片将一起' + archive + '。' : ''}
            {book.archived
              ? '移出后可在相册里浏览和复拍。'
              : '归档后仍可在相册选项的「已归档」中查看和恢复。'}
          </p>
          <div className="file-actions">
            <button className="porcelain" disabled={busy} onClick={close}>
              取消
            </button>
            <button
              className="porcelain"
              disabled={busy}
              onClick={() =>
                run(
                  () => updateBook(book.id, { archived: !book.archived }),
                  () => app.grid(book.archived ? 'archive' : 'photos'),
                )
              }
            >
              确认{archive}
            </button>
          </div>
        </>
      )}
      {tool === 'delete' && (
        <>
          <div className="backup-summary">
            <Picture frame={frame} look={book.look} small />
            {label(frame)}
          </div>
          <p>这张照片和原片将从本机永久删除。{same ? '其他照片会保留。' : ''}</p>
          <div className="file-actions">
            <button className="porcelain" disabled={busy} onClick={close}>
              取消
            </button>
            <button
              className="porcelain destruction"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const last = await removePhoto(book.id, frame.id)
                  if (last) rememberCamera(book.id)
                  clearPreviews()
                }, afterDelete)
              }
            >
              永久删除
            </button>
          </div>
        </>
      )}
      <ErrorLine error={error} />
    </Sheet>
  )
}

function Adjust({ photo, close }: { photo: Photo; close: () => void }) {
  const { group, frame } = photo
  const [original, set] = useState<Blob>()
  const [adjust, change] = useState(frame.adjust)
  const [guide, toggle] = useState(false)
  const [error, report] = useState('')
  const [busy, lock] = useState(false)
  const src = useObjectURL(original)
  const points = useRef(new Map<number, Point>())
  const undo = useRef([frame.adjust])
  useEffect(() => {
    getImage(frame.id)
      .then(set)
      .catch((e) => report(failure(e)))
  }, [frame.id])
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (!points.current.has(e.pointerId)) return
    const rect = e.currentTarget.getBoundingClientRect()
    const from = points.current.get(e.pointerId)!
    const to = { x: e.clientX, y: e.clientY }
    const other = [...points.current.entries()].find(([id]) => id !== e.pointerId)?.[1]
    points.current.set(e.pointerId, to)
    if (other) {
      const angle = (p: Point) => Math.atan2(p.y - other.y, p.x - other.x)
      const mid = (p: Point) => ({ x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 })
      const distance = (p: Point) => Math.max(1, Math.hypot(p.x - other.x, p.y - other.y))
      const delta = angle(to) - angle(from)
      change((prev) =>
        pinch(
          prev,
          frame,
          rect,
          mid(from),
          mid(to),
          Math.atan2(Math.sin(delta), Math.cos(delta)),
          distance(to) / distance(from),
        ),
      )
    } else
      change((prev) => ({
        ...prev,
        x: clamp(prev.x + (to.x - from.x) / rect.width, -0.5, 0.5),
        y: clamp(prev.y + (to.y - from.y) / rect.height, -0.5, 0.5),
      }))
  }
  function start() {
    if (undo.current.at(-1) !== adjust) undo.current.push(adjust)
  }
  async function save() {
    if (!original || busy) return
    if (adjust === frame.adjust) {
      close()
      return
    }
    lock(true)
    try {
      const { thumb, color } = await thumbnail(original, group.book.ratio, adjust)
      await editPhoto(frame, { adjust, color }, {}, thumb)
      clearPreviews()
      close()
    } catch (e) {
      report(failure(e))
      lock(false)
    }
  }
  return (
    <Sheet title="调整构图" locked={busy} className="adjust-sheet" close={close}>
      <div className="adjust-area">
        <div
          className="adjust-plane"
          style={{ '--ratio': group.book.ratio } as React.CSSProperties}
          onPointerDown={(e) => {
            if (points.current.size >= 2 || busy) return
            if (!points.current.size) start()
            e.currentTarget.setPointerCapture(e.pointerId)
            points.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
          }}
          onPointerMove={move}
          onLostPointerCapture={(e) => points.current.delete(e.pointerId)}
        >
          {src && (
            <img
              alt="构图预览"
              draggable={false}
              src={src}
              style={imagePlacement(group.book.ratio, frame.width, frame.height, adjust)}
            />
          )}
          {guide && <Picture frame={counterpart(photo)} style={{ opacity: 0.32 }} />}
        </div>
      </div>
      <div className="adjust-tools">
        <button
          onClick={() => {
            const old = undo.current.pop()
            if (old) change(old)
          }}
        >
          <Undo2 />
          撤销
        </button>
        {group.frames.length > 1 && (
          <button aria-pressed={guide} onClick={() => toggle(!guide)}>
            残影
          </button>
        )}
        <button
          onClick={() => {
            start()
            change(neutral)
          }}
        >
          还原
        </button>
      </div>
      <label className="studio-level">
        旋转 <output>{adjust.angle.toFixed(1)}°</output>
        <input
          type="range"
          aria-label="旋转"
          min="-45"
          max="45"
          step=".1"
          value={adjust.angle}
          onPointerDown={start}
          onChange={(e) => change({ ...adjust, angle: e.target.valueAsNumber })}
        />
      </label>
      <label className="studio-level">
        缩放 <output>{adjust.zoom.toFixed(2)}×</output>
        <input
          type="range"
          aria-label="缩放"
          min="1"
          max="4"
          step=".01"
          value={adjust.zoom}
          onPointerDown={start}
          onChange={(e) => change({ ...adjust, zoom: e.target.valueAsNumber })}
        />
      </label>
      <ErrorLine error={error} />
      <button className="porcelain full" disabled={!src || busy} onClick={save}>
        完成
      </button>
    </Sheet>
  )
}
