import { useEffect, useRef, useState, type PointerEvent, type CSSProperties } from 'react'
import {
  Check,
  X,
  Undo2,
  RotateCcw,
  Download,
  Focus,
  Move,
  ZoomIn,
  RotateCw,
  AlignCenter,
  Eye,
  Scan,
  ArrowLeftRight,
} from 'lucide-react'
import {
  type Point,
  type Frame,
  type Draft,
  type Adjustment,
  type Collection,
  type Look,
  overlayPrefs,
  newBook,
  neutral,
  reference,
  saveFrame,
  uid,
  failure,
  fileExt,
  validTime,
} from './model'
import { imagePlacement, constrain, pinch } from './geometry'
import { ErrorLine, IconButton, Picture, Tone, Busy, useObjectURL, useApp, Sheet, useLatest } from './ui'
import { thumbnail, styled, clearPreviews } from './imaging'
import { download } from './exports'
import { rememberCamera } from './cameraStream'
import { alignPhoto } from './assistance'
import { GhostLayer, GhostModes } from './Ghost'
import { Targets, PointLayer } from './PointLayer'

type Gesture = { start: Adjustment; origin: Point; angle: number; distance: number }
function twoPoints(map: Map<number, Point>) {
  const [a, b] = [...map.values()]
  if (!a || !b) return { origin: a, angle: 0, distance: 0 }
  return {
    origin: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    angle: Math.atan2(b.y - a.y, b.x - a.x),
    distance: Math.hypot(b.y - a.y, b.x - a.x),
  }
}

function useTransform(current: Adjustment, draft: Draft) {
  const [adjust, set] = useState(current)
  const [past, setPast] = useState<Adjustment[]>([])
  const pointers = useRef(new Map<number, Point>())
  const gesture = useRef<Gesture | null>(null)
  const remember = () =>
    setPast((m) => (JSON.stringify(m.at(-1)) === JSON.stringify(adjust) ? m : [...m.slice(-39), adjust]))
  const recorded = useRef(false)
  const begin = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    if (pointers.current.size === 0) recorded.current = false
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    gesture.current = { start: adjust, ...twoPoints(pointers.current) }
  }
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (!gesture.current || !pointers.current.has(e.pointerId)) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const { start, origin, angle, distance } = gesture.current
    const next = twoPoints(pointers.current)
    const rect = e.currentTarget.getBoundingClientRect()
    const delta = next.angle - angle
    if (!recorded.current) {
      if (distance <= 4 && Math.hypot(next.origin.x - origin.x, next.origin.y - origin.y) < 1) return
      remember()
      recorded.current = true
    }
    if (distance > 4) {
      set(
        pinch(
          start,
          draft,
          rect,
          origin,
          next.origin,
          Math.atan2(Math.sin(delta), Math.cos(delta)),
          next.distance / distance,
        ),
      )
      return
    }
    set(
      constrain({
        ...start,
        x: start.x + (next.origin.x - origin.x) / rect.width,
        y: start.y + (next.origin.y - origin.y) / rect.height,
      }),
    )
  }
  const end = (e: PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.delete(e.pointerId)) return
    gesture.current = pointers.current.size ? { start: adjust, ...twoPoints(pointers.current) } : null
  }
  function key(e: React.KeyboardEvent) {
    const axis: Record<string, Point> = {
      ArrowLeft: { x: -1, y: 0 },
      ArrowRight: { x: 1, y: 0 },
      ArrowUp: { x: 0, y: -1 },
      ArrowDown: { x: 0, y: 1 },
    }
    const d = axis[e.key]
    if (!d) return
    e.preventDefault()
    remember()
    set(constrain({ ...adjust, x: adjust.x + d.x * 0.003, y: adjust.y + d.y * 0.003 }))
  }
  return {
    adjust,
    remember,
    set,
    canUndo: !!past.length,
    undo: () => {
      if (past.length) {
        set(past.at(-1)!)
        setPast(past.slice(0, -1))
      }
    },
    reset: () => {
      remember()
      set(neutral)
    },
    handlers: {
      onPointerDown: begin,
      onPointerMove: move,
      onPointerUp: end,
      onPointerCancel: end,
      onLostPointerCapture: end,
      onKeyDown: key,
    },
  }
}

export function Editor({
  bookId,
  collection,
  draft,
  editing,
  initialRatio,
  referenceId,
  topic,
  back,
  retake,
  confirm,
  setConfirm,
}: {
  bookId?: string
  referenceId?: string
  confirm: boolean
  setConfirm: (open: boolean) => void
  collection?: Collection
  draft: Draft
  editing?: Frame
  initialRatio?: number
  topic?: string
  back: () => void
  retake: () => void
}) {
  const app = useApp()
  const [empty] = useState(() => newBook(topic))
  const book = collection?.book || empty
  const isBase = !collection || book.baseId === editing?.id
  const base =
    collection && !isBase
      ? (collection.frames.find((f) => f.id === referenceId) ?? reference(collection))
      : undefined
  const [tab, setTab] = useState<'photo' | 'adjust' | 'anchors'>('photo')
  const [title, setTitle] = useState(book.title)
  const [ratio, setRatio] = useState(
    collection?.book.ratio || initialRatio || (draft.width > draft.height ? 4 / 3 : 3 / 4),
  )
  const [note, setNote] = useState(editing?.note || '')
  const [at, setAt] = useState(draft.at)
  const [memo, setMemo] = useState(book.memo)
  const [pointTip, setPointTip] = useState('')
  const [mark, setMark] = useState({
    points: book.anchors,
    framing: JSON.stringify(editing?.adjust || neutral),
  })
  const [look, setLook] = useState<Look>(book.look)
  const [warm, setWarm] = useState<Blob>()
  const [showOriginal, setShowOriginal] = useState(false)
  const prefs = draft.overlay ?? overlayPrefs(book)
  const [opacity, setOpacity] = useState(prefs.opacity)
  const [mode, setMode] = useState(prefs.style)
  const [peeking, peek] = useState(false)
  const [aligning, align] = useState(false)
  const [advice, advise] = useState<{ text: string; framing: string }>()
  const raw = useRef<HTMLImageElement>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const t = useTransform(editing?.adjust || neutral, draft)
  const framing = JSON.stringify(t.adjust)
  const anchors = mark.framing === framing ? mark.points : []
  const useDusk = look === 'dusk' && tab === 'photo' && !showOriginal
  useEffect(() => {
    let still = true
    if (useDusk && !warm)
      styled(draft.original, 'dusk')
        .then((blob) => {
          if (still) setWarm(blob)
        })
        .catch((e) => {
          if (still) {
            setLook('original')
            setError(failure(e))
          }
        })
    return () => {
      still = false
    }
  }, [draft.original, warm, useDusk])
  const src = useObjectURL(useDusk && warm ? warm : draft.original)
  const latest = useLatest({ framing, tab })
  const tryAlign = async () => {
    const img = raw.current
    if (!base || !book.anchors.length || !img || aligning || busy) return
    align(true)
    advise(undefined)
    try {
      await img.decode()
      const result = await alignPhoto(base, ratio, book.anchors, img, t.adjust)
      if (!img.isConnected || latest.current.framing !== framing || latest.current.tab !== 'adjust') return
      if (result.kind === 'apply') {
        t.remember()
        t.set(result.value)
        advise({ text: '已按参考点微调，请检查边缘。可以撤销。', framing: JSON.stringify(result.value) })
      } else
        advise({
          text:
            result.kind === 'aligned'
              ? '参考点很接近，已保留当前构图。'
              : result.kind === 'limited'
                ? '已找到参考点，但裁切后偏差仍大。构图未变。'
                : '匹配不够稳定，构图未变。可以拖动微调。',
          framing,
        })
    } catch {
      if (img.isConnected) advise({ text: '暂时无法匹配，可以手动微调。', framing })
    } finally {
      align(false)
    }
  }
  const hold = useRef(false)
  const name = title.trim() || '未命名摄影书'
  const save = async () => {
    if (busy || hold.current || aligning) return
    if (bookId && !collection) {
      setError('这本摄影书已被移除。请先下载原片。')
      return
    }
    if (!validTime(at)) {
      setTab('photo')
      setError('请选择完整的拍摄日期和时间')
      return
    }
    setBusy(true)
    hold.current = true
    setError('')
    try {
      const { thumb, color } = await thumbnail(draft.original, ratio, t.adjust)
      const frame: Frame = {
        id: editing?.id || uid(),
        bookId: book.id,
        at,
        created: editing?.created || Date.now(),
        note: note.trim(),
        adjust: t.adjust,
        width: draft.width,
        height: draft.height,
        color,
        facing: editing?.facing ?? draft.facing,
      }
      const next = { ...book, title: name, ratio, look }
      if (collection && draft.overlay) {
        const { style, opacity, assist } = draft.overlay
        next.mode = style === 'outline' ? 'full' : style
        next.outline = style === 'outline'
        next.opacity = opacity
        next.assist = assist
      }
      if (isBase) {
        next.anchors = anchors
        next.memo = memo.trim()
        if (!anchors.length && next.mode === 'local') next.mode = 'full'
        if (anchors.length && anchors !== book.anchors) {
          next.mode = 'local'
          next.outline = false
        }
      }
      await saveFrame(
        next,
        frame,
        { id: frame.id, original: draft.original, thumb },
        editing ? 'edit' : 'create',
      )
      if (draft.camera && draft.facing)
        rememberCamera(book.id, { facing: draft.facing, deviceId: draft.deviceId })
      if (!collection) void navigator.storage?.persist?.().catch(() => {})
      clearPreviews()
      app.album(next, frame.id, !!collection && collection.frames.length === 1 && !editing)
      app.toast(editing ? '已保存更改' : collection ? '已加入摄影书' : '已创建摄影书')
    } catch (e) {
      setError(failure(e))
      setBusy(false)
      hold.current = false
    }
  }
  return (
    <main className="edit-page page">
      <header className="editor-header">
        <IconButton label="关闭编辑" onClick={() => setConfirm(true)} disabled={busy || aligning}>
          <X />
        </IconButton>
        <h1>{editing ? '编辑照片' : collection ? book.title : '第一张照片'}</h1>
        <button className="text-btn" onClick={save} disabled={busy || aligning}>
          {busy ? '保存中…' : '保存'}
          <Check />
        </button>
      </header>
      <div className="edit-content" style={{ '--ratio': ratio } as CSSProperties}>
        <section className="edit-preview">
          <div className="preview-mat">
            <div
              className={'edit-image mode-' + tab}
              style={{ aspectRatio: ratio }}
              {...(tab === 'adjust' && !aligning ? t.handlers : {})}
              tabIndex={tab === 'adjust' ? 0 : undefined}
              onContextMenu={(e) => e.preventDefault()}
            >
              {src && (
                <img
                  ref={raw}
                  className="editable"
                  src={src}
                  alt="当前构图"
                  draggable={false}
                  style={imagePlacement(ratio, draft.width, draft.height, t.adjust)}
                />
              )}
              {tab === 'adjust' &&
                (base ? (
                  <>
                    <GhostLayer frame={base} mode={mode} points={book.anchors} opacity={opacity} />
                    {mode === 'local' && <Targets points={book.anchors} />}
                  </>
                ) : (
                  <div className="grid-lines" />
                ))}
              {tab === 'photo' && base && peeking && <Picture frame={base} look={look} className="ghost" />}
              {tab === 'anchors' && (
                <PointLayer
                  points={anchors}
                  advise={setPointTip}
                  adjust={t.adjust}
                  change={(points) => setMark({ points, framing })}
                />
              )}
              {aligning && <Busy label="正在匹配参考点…" />}
              {useDusk && !warm && <Busy label="显影中…" />}
            </div>
          </div>
          <div className="edit-hint">
            {tab === 'adjust' ? (
              base && book.anchors.length ? (
                <button className="text-btn align-action" onClick={tryAlign} disabled={aligning || busy}>
                  <Scan />
                  按参考点对齐
                </button>
              ) : (
                <>
                  <Move />
                  拖动平移，双指缩放或旋转
                </>
              )
            ) : tab === 'anchors' ? (
              <>
                <Focus />
                <span className={pointTip ? 'point-tip' : ''} role="status">
                  {pointTip || '按住放大，拖动定位（' + anchors.length + '/2）'}
                </span>
              </>
            ) : draft.camera ? (
              <button className="text-btn" disabled={busy || aligning} onClick={retake}>
                <RotateCcw />
                重拍
              </button>
            ) : (
              <span>
                {draft.width} × {draft.height}
              </span>
            )}
            {tab === 'photo' && isBase && (
              <button className="text-btn set-anchors" disabled={busy} onClick={() => setTab('anchors')}>
                <Focus />
                {anchors.length ? anchors.length + ' 处参考点' : '选参考点'}
              </button>
            )}
            {tab === 'photo' && base && (
              <button
                className="text-btn compare-hold"
                aria-pressed={peeking}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId)
                  peek(true)
                }}
                onLostPointerCapture={() => peek(false)}
                onPointerUp={() => peek(false)}
                onPointerCancel={() => peek(false)}
                onContextMenu={(e) => e.preventDefault()}
                onBlur={() => peek(false)}
                onClick={(e) => {
                  if (!e.detail) peek((v) => !v)
                }}
              >
                <ArrowLeftRight />
                按住对照
              </button>
            )}
            {tab === 'photo' && look === 'dusk' && (
              <button className="text-btn" onClick={() => setShowOriginal(!showOriginal)}>
                <Eye />
                {showOriginal ? '看晚照' : '看原色'}
              </button>
            )}
          </div>
        </section>
        <section className="edit-options">
          <div className="segments-wrap">
            <div className="segmented">
              <button aria-pressed={tab === 'photo'} onClick={() => setTab('photo')}>
                照片
              </button>
              <button aria-pressed={tab === 'adjust'} onClick={() => setTab('adjust')}>
                对齐微调
              </button>
              {isBase && (
                <button aria-pressed={tab === 'anchors'} onClick={() => setTab('anchors')}>
                  机位
                </button>
              )}
            </div>
          </div>
          {tab === 'photo' && (
            <>
              {!collection && (
                <label className="field">
                  摄影书名称
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={32}
                    placeholder="起个名字，例如「卧室的窗」"
                  />
                </label>
              )}
              <label className="field">
                拍摄时间
                <input
                  type="datetime-local"
                  min="0001-01-01T00:00"
                  max="9999-12-31T23:59"
                  value={at}
                  onChange={(e) => setAt(e.target.value)}
                />
              </label>
              <label className="field">
                这一刻
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={120}
                  placeholder="写一句想记住的话（可选）"
                />
              </label>
              {!collection && (
                <div className="field-row">
                  <span>画幅</span>
                  <div className="segmented">
                    {[3 / 4, 4 / 3].map((n) => (
                      <button
                        key={n}
                        aria-pressed={ratio === n}
                        onClick={() => {
                          if (n !== ratio) {
                            setRatio(n)
                            setMark({ points: [], framing })
                            t.reset()
                          }
                        }}
                      >
                        {n < 1 ? '3:4 竖' : '4:3 横'}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="field-row">
                <span>整本影调</span>
                <Tone
                  look={look}
                  onChange={(value) => {
                    setLook(value)
                    setShowOriginal(false)
                  }}
                />
              </div>
              <p className="hint">
                {!collection
                  ? '本书将沿用这个画幅。点「机位」可以标记固定参照物。'
                  : '影调应用于整本摄影书。原片始终保留。'}
              </p>
            </>
          )}
          {tab === 'adjust' && (
            <>
              {base && (
                <GhostModes
                  mode={mode}
                  select={setMode}
                  local={book.anchors.length > 0}
                  disabled={aligning}
                />
              )}
              {base && (
                <label className="slider-field">
                  <span>
                    <AlignCenter />
                    参考图浓度
                  </span>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    disabled={aligning || mode === 'none'}
                    value={opacity}
                    onChange={(e) => setOpacity(+e.target.value)}
                  />
                  <output>{opacity}%</output>
                </label>
              )}
              <label className="slider-field">
                <span>
                  <ZoomIn />
                  缩放
                </span>
                <input
                  type="range"
                  min={1}
                  max={4}
                  step={0.01}
                  value={t.adjust.zoom}
                  disabled={aligning}
                  onPointerDown={t.remember}
                  onKeyDown={t.remember}
                  onChange={(e) => t.set({ ...t.adjust, zoom: +e.target.value })}
                />
                <output>{t.adjust.zoom.toFixed(2)}×</output>
              </label>
              <label className="slider-field">
                <span>
                  <RotateCw />
                  旋转
                </span>
                <input
                  type="range"
                  min={-45}
                  max={45}
                  step={0.1}
                  value={t.adjust.angle}
                  disabled={aligning}
                  onPointerDown={t.remember}
                  onKeyDown={t.remember}
                  onChange={(e) => t.set({ ...t.adjust, angle: +e.target.value })}
                />
                <output>{t.adjust.angle.toFixed(1)}°</output>
              </label>
              <div className="field-row">
                <button className="text-btn" disabled={aligning || !t.canUndo} onClick={t.undo}>
                  <Undo2 />
                  撤销
                </button>
                <button className="text-btn" disabled={aligning} onClick={t.reset}>
                  <RotateCcw />
                  恢复原始构图
                </button>
              </div>
              {advice && advice.framing === framing ? (
                <p className="align-advice" role="status">
                  {advice.text}
                </p>
              ) : (
                <p className="hint adjust-caption">
                  {isBase ? '调整基准构图后需重新标记参考点。' : '拖动平移，双指缩放或旋转。成片不含残影。'}
                </p>
              )}
            </>
          )}
          {tab === 'anchors' && (
            <>
              <div className="field-row">
                <span>局部残影参考点</span>
                <button className="text-btn" onClick={() => setMark({ points: [], framing })}>
                  清除标记
                </button>
              </div>
              <p className="hint">
                选一到两处固定的窗角、门框。轻点标记可移除，拖动可以改位置。下次会在这里显示局部残影。
              </p>
              <label className="field">
                机位笔记
                <input
                  placeholder="例如，靠着门框，手机举到胸口"
                  value={memo}
                  maxLength={120}
                  onChange={(e) => setMemo(e.target.value)}
                />
              </label>
            </>
          )}
          <ErrorLine error={error} />
          {error && (
            <button
              className="text-btn"
              onClick={() =>
                download(
                  new File([draft.original], '照旧原片.' + fileExt(draft.original), {
                    type: draft.original.type,
                  }),
                )
              }
            >
              <Download />
              先下载原片
            </button>
          )}
          <button className="btn primary full save-photo" disabled={busy || aligning} onClick={save}>
            {busy ? '正在保存…' : editing ? '保存更改' : collection ? '留下这张' : '创建摄影书'}
          </button>
        </section>
      </div>
      {confirm && !busy && (
        <Sheet title={editing ? '放弃更改？' : '放弃这张照片？'} close={() => setConfirm(false)}>
          <p className="description">离开后，本次未保存的内容将丢失。</p>
          <div className="actions">
            <button className="btn secondary" onClick={() => setConfirm(false)}>
              继续编辑
            </button>
            <button className="btn destructive" onClick={back}>
              放弃
            </button>
          </div>
        </Sheet>
      )}
    </main>
  )
}
