import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowDown,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Eye,
  Grid3X3,
  Images,
  ImagePlus,
  Copy,
  LoaderCircle,
  RefreshCw,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { type Collection, type Frame, clockText, dateText, failure } from './model'
import { canShoot, recallCamera, rememberCamera, useCamera } from './cameraStream'
import { messages, sound } from './cameraFeedback'
import { grab, readDraft } from './imaging'
import { storeShot } from './studioSave'
import { useHoldShutter } from './useHoldShutter'
import { ReferencePicker } from './ReferencePicker'
import { IconButton, Picture, Sheet, useApp, useObjectURL } from './ui'

interface StudioProps {
  items: Collection[]
  initialBookId?: string
  initialFrameId?: string
  storageError?: string
  blocked: boolean
}
const opacityKey = 'still-here.ghost-opacity'
function initialOpacity() {
  try {
    const n = Number(localStorage.getItem(opacityKey))
    if (n >= 10 && n <= 70) return n
  } catch {
    /* Settings are optional in private browsing. */
  }
  return 25
}

function latestPhoto(items: Collection[]) {
  let newest: { collection: Collection; frame: Frame } | undefined
  for (const collection of items) {
    if (collection.book.archived) continue
    for (const frame of collection.frames)
      if (!newest || frame.created > newest.frame.created) newest = { collection, frame }
  }
  return newest
}

const horizontal = '(orientation: landscape) and (max-height: 600px)'
export function Studio({ items, initialBookId, initialFrameId, storageError, blocked }: StudioProps) {
  const app = useApp()
  const [selected, setSelected] = useState(
    () => initialFrameId ?? items.find((c) => c.book.id === initialBookId)?.frames.at(-1)?.id,
  )
  const [decoded, setDecoded] = useState<string>()
  const [grid, setGrid] = useState(false)
  const [landscape, setLandscape] = useState(() => matchMedia(horizontal).matches)
  const [opacity, setOpacity] = useState(initialOpacity)
  const [panel, show] = useState<'picker' | 'settings' | 'recent'>()
  const [saving, setSaving] = useState<'shot' | 'import'>()
  const [error, setError] = useState('')
  const [unsaved, setUnsaved] = useState<Blob>()
  const recoveryUrl = useObjectURL(unsaved)
  const upload = useRef<HTMLInputElement>(null)
  const lock = useRef(false)
  const recent = useMemo(() => latestPhoto(items), [items])
  const collection = useMemo(
    () =>
      selected ? items.find((c) => !c.book.archived && c.frames.some((f) => f.id === selected)) : undefined,
    [items, selected],
  )
  const ref = collection?.frames.find((f) => f.id === selected)
  const ratio = collection?.book.ratio ?? (landscape ? 4 / 3 : 3 / 4)
  const [initialLens] = useState(() => {
    const saved = recallCamera(initialBookId)
    if (saved && (!ref?.facing || ref.facing === saved.facing)) return saved
    return { facing: ref?.facing ?? ('environment' as const) }
  })
  const camera = useCamera(initialLens)
  const ready = camera.status === 'ready'
  const fallback =
    camera.status !== 'loading' && camera.status !== 'ready' ? messages[camera.status] : undefined
  const disabled = !!saving || !!storageError || blocked || !!unsaved
  const allowed = ready && !disabled && !panel && (!selected || !!ref)
  const close = () => show(undefined)
  const togglePicker = () => show(panel === 'picker' ? undefined : 'picker')

  useEffect(() => {
    const query = matchMedia(horizontal)
    const rotate = () => setLandscape(query.matches)
    query.addEventListener('change', rotate)
    return () => query.removeEventListener('change', rotate)
  }, [])
  useEffect(() => {
    if (!unsaved && !saving) return
    const prevent = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', prevent)
    return () => window.removeEventListener('beforeunload', prevent)
  }, [unsaved, saving])

  function pick(group: Collection, photo: Frame) {
    if (photo.id !== selected) setDecoded(undefined)
    setSelected(photo.id)
    setError('')
    close()
    const remembered = recallCamera(group.book.id)
    const lens =
      remembered && (!photo.facing || photo.facing === remembered.facing)
        ? remembered
        : { facing: photo.facing ?? camera.actual.facing }
    if (
      ready &&
      (lens.facing !== camera.actual.facing || (lens.deviceId && lens.deviceId !== camera.actual.deviceId))
    )
      camera.chooseCamera(lens)
  }
  async function shoot() {
    const node = camera.video.current
    if (lock.current || !allowed || !node || !canShoot(node)) return
    lock.current = true
    let original: Blob | undefined
    try {
      // Read the video synchronously in the release event, before feedback,
      // encoding or storage. The reference is a separate DOM layer.
      const capture = grab(node)
      setSaving('shot')
      setError('')
      sound()
      const draft = await capture
      original = draft.original
      const frame = await storeShot({ ...draft, facing: camera.actual.facing }, ratio, collection?.book)
      rememberCamera(frame.bookId, camera.actual)
      if (!items.length) void navigator.storage?.persist?.().catch(() => {})
    } catch (err) {
      setUnsaved(original)
      setError(failure(err))
    } finally {
      lock.current = false
      setSaving(undefined)
    }
  }
  async function importReference(file: File) {
    if (lock.current || disabled) return
    lock.current = true
    close()
    setSaving('import')
    setError('')
    try {
      const draft = await readDraft(file)
      const photo = await storeShot(draft, draft.width > draft.height ? 4 / 3 : 3 / 4)
      setSelected(photo.id)
      if (!items.length) void navigator.storage?.persist?.().catch(() => {})
    } catch (err) {
      setError(failure(err))
    } finally {
      lock.current = false
      setSaving(undefined)
    }
  }
  const { phase, shutterRef, holdProps } = useHoldShutter({
    enabled: allowed && !!ref && decoded === ref.id,
    referenceId: ref?.id,
    onShoot: shoot,
  })
  const openFile = () => upload.current?.click()

  return (
    <main className="studio" aria-label="照旧相机" data-phase={phase}>
      <div className="studio-body">
        <header className="studio-header">
          <IconButton label="构图网格" aria-pressed={grid} onClick={() => setGrid(!grid)}>
            <Grid3X3 />
          </IconButton>
          <img
            alt="Still Here"
            className="studio-logo"
            src={import.meta.env.BASE_URL + 'still-here-wordmark.svg'}
            draggable={false}
          />
          <IconButton label="设置" disabled={!!saving} onClick={() => show('settings')}>
            <SlidersHorizontal />
          </IconButton>
        </header>
        <section className="studio-stage" aria-label="取景器">
          <div className="studio-view" style={{ '--ratio': ratio } as CSSProperties}>
            <video ref={camera.video} playsInline autoPlay muted disablePictureInPicture />
            {ref && (
              <Picture
                key={ref.id}
                frame={ref}
                className="studio-ghost"
                style={{ opacity: phase === 'idle' ? 0 : opacity / 100 }}
                onDecoded={(ok) => {
                  setDecoded(ok ? ref.id : undefined)
                  if (!ok) setError('无法读取参考照片，请重新选择')
                }}
              />
            )}
            {grid && ready && <div className="studio-grid" aria-hidden />}
            {saving === 'shot' && <div className="studio-blink" aria-hidden />}
          </div>
          {(!ready || saving === 'import' || storageError) && (
            <div className="studio-fallback" role="status">
              {storageError ? (
                <p>{storageError}</p>
              ) : saving === 'import' ? (
                '正在导入…'
              ) : fallback ? (
                <>
                  <strong>{fallback[0]}</strong>
                  <p>{fallback[1]}</p>
                  <div>
                    <button onClick={camera.reset}>重新开启</button>
                    {!panel && <button onClick={openFile}>从相册导入</button>}
                  </div>
                </>
              ) : (
                <>
                  <LoaderCircle className="spin" />
                  {camera.recovering ? '正在恢复取景…' : '正在打开相机…'}
                </>
              )}
            </div>
          )}
          {error && !unsaved && (
            <div className="studio-error" role="alert">
              {error}
              <IconButton label="关闭提示" onClick={() => setError('')}>
                <X />
              </IconButton>
            </div>
          )}
          {panel === 'picker' && (
            <ReferencePicker
              items={items}
              selectedId={ref?.id}
              onPick={pick}
              onImport={openFile}
              onClose={close}
            />
          )}
        </section>

        <footer className="studio-deck">
          <div className="studio-modes">
            {selected ? (
              <>
                <button
                  className="studio-selected"
                  aria-label="更换参考照片"
                  aria-expanded={panel === 'picker'}
                  onClick={togglePicker}
                  disabled={disabled}
                >
                  {ref && (
                    <>
                      <Picture frame={ref} small />
                      {dateText(ref.at).slice(5)}
                    </>
                  )}
                  {panel === 'picker' ? <ChevronUp /> : <ChevronDown />}
                </button>
                <button
                  className="studio-hold"
                  aria-label="按住看"
                  aria-description="按住看残影，下滑至快门，松开拍摄。滑回取消。"
                  {...holdProps}
                >
                  {phase === 'armed' ? (
                    '松开拍摄'
                  ) : phase === 'holding' ? (
                    <>
                      <ArrowDown />
                      滑入快门
                    </>
                  ) : (
                    <>
                      <Eye />
                      按住看
                    </>
                  )}
                </button>
                <IconButton
                  label="退出复拍"
                  disabled={disabled}
                  onClick={() => {
                    setSelected(undefined)
                    setDecoded(undefined)
                    close()
                    setError('')
                  }}
                >
                  <X />
                </IconButton>
              </>
            ) : (
              <button
                className="studio-repeat"
                aria-label="复拍"
                aria-expanded={panel === 'picker'}
                disabled={disabled}
                onClick={togglePicker}
              >
                <Copy /> 复拍 {panel === 'picker' ? <ChevronDown /> : <ChevronUp />}
              </button>
            )}
          </div>
          <div className="studio-controls">
            <button
              className="studio-last"
              disabled={disabled}
              aria-label={recent ? '最近照片' : '从相册添加照片'}
              onClick={() => (recent ? show('recent') : openFile())}
            >
              {recent ? <Picture key={recent.frame.id} frame={recent.frame} small /> : <ImagePlus />}
            </button>
            <button
              className="studio-shutter"
              ref={shutterRef}
              aria-label="拍摄"
              aria-busy={saving === 'shot'}
              disabled={!allowed}
              onClick={shoot}
            >
              <span className="studio-rim">
                <span className="studio-enamel">
                  <span className="studio-silver" />
                </span>
              </span>
            </button>
            <IconButton
              label="切换镜头"
              className="studio-flip"
              disabled={!!saving || !ready}
              onClick={() => {
                close()
                camera.flip()
              }}
            >
              <RefreshCw />
            </IconButton>
          </div>
        </footer>
      </div>
      <input
        hidden
        ref={upload}
        type="file"
        aria-label="导入参考照片"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/avif,image/gif"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void importReference(file)
        }}
      />
      {panel === 'settings' && (
        <Sheet title="拍摄设置" className="studio-sheet" close={close}>
          <label className="studio-level">
            残影浓度 <output>{opacity}%</output>
            <input
              type="range"
              aria-label="残影浓度"
              min="10"
              max="70"
              step="5"
              value={opacity}
              onChange={(e) => {
                const n = e.target.valueAsNumber
                setOpacity(n)
                try {
                  localStorage.setItem(opacityKey, String(n))
                } catch {
                  /* In-memory only. */
                }
              }}
            />
          </label>
          <p>选好参考照片，按住看残影。向下滑入快门，稳住后松手拍摄。滑回原处即可取消。</p>
          {camera.alternatives && (
            <label className="studio-lenses">
              镜头
              <select
                aria-label="镜头"
                value={camera.actual.deviceId ?? ''}
                onChange={(e) => {
                  camera.select(e.target.value)
                  close()
                }}
              >
                {camera.alternatives.map((lens) => (
                  <option value={lens.id} key={lens.id}>
                    {lens.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button className="studio-row" onClick={() => app.shelf()}>
            <Images />
            照片管理
            <ChevronRight />
          </button>
          <button
            className="studio-row"
            onClick={() => {
              close()
              app.popup('settings')
            }}
          >
            存储与备份
            <ChevronRight />
          </button>
          <p>照片只保存在此浏览器中。清除网站数据前，请先导出备份。</p>
          <a className="studio-classic" href="?classic=1">
            使用旧版界面
          </a>
        </Sheet>
      )}
      {panel === 'recent' && recent && (
        <Sheet title="最近照片" className="studio-sheet" close={close}>
          <Picture
            frame={recent.frame}
            className="studio-review"
            style={{ aspectRatio: recent.collection.book.ratio }}
            alt="最近照片"
          />
          <p>
            {dateText(recent.frame.at)}　{clockText(recent.frame.at)}
          </p>
          <div className="studio-actions">
            <button onClick={() => app.album(recent.collection.book, recent.frame.id)}>查看记录</button>
            <button onClick={() => pick(recent.collection, recent.frame)}>复拍</button>
          </div>
        </Sheet>
      )}
      {unsaved && (
        <Sheet
          title="这张照片还未保存"
          className="studio-sheet"
          close={() => {
            setUnsaved(undefined)
            setError('')
          }}
        >
          <p role="alert">{error}</p>
          <p>关闭前请先下载原片。</p>
          <a className="studio-row" download="Still-Here.jpg" href={recoveryUrl}>
            下载原片
          </a>
        </Sheet>
      )}
    </main>
  )
}
