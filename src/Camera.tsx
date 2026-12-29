import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  Aperture,
  CircleAlert,
  Ellipsis,
  Eye,
  Focus,
  Grid3X3,
  ImagePlus,
  MapPin,
  RefreshCcw,
  RotateCcw,
  Timer,
  X,
} from 'lucide-react'
import {
  type Collection,
  type GhostMode,
  type Draft,
  type Point,
  type Facing,
  dateText,
  reference,
  clockText,
  updateBook,
  failure,
} from './model'
import {
  Busy,
  IconButton,
  Picture,
  PhotoPicker,
  Sheet,
  Targets,
  useApp,
  useLatest,
  MarkPoints,
  ErrorLine,
} from './ui'
import { getSound } from './Panels'
import { grab } from './imaging'

type CameraStatus = 'loading' | 'ready' | 'denied' | 'absent' | 'waiting' | 'error'
const messages = {
  denied: ['相机权限未开启', '请在浏览器的网站设置里允许使用相机，再点下方重试。也可以直接导入照片。'],
  absent: ['暂时没有可用的相机', '连接摄像头或在手机的 Safari 中打开安全链接。也可以从相册选一张照片。'],
  waiting: ['相机已暂停', '回到取景时，点一下重新开启相机。'],
  error: ['相机暂时无法启动', '请关闭正在使用相机的其他应用，再重新试试。'],
}

function useCamera(facing?: Facing) {
  const video = useRef<HTMLVideoElement>(null)
  const [status, set] = useState<CameraStatus>('loading')
  const [front, setFront] = useState(facing === 'user')
  const [retry, rerun] = useState(0)
  const reset = useCallback(() => rerun((n) => n + 1), [])
  useEffect(() => {
    const target = video.current!
    let seq = 0
    let stream: MediaStream | undefined
    function stop() {
      seq++
      stream?.getTracks().forEach((track) => {
        track.onended = null
        track.stop()
      })
      stream = undefined
      target.srcObject = null
    }
    async function start() {
      stop()
      if (document.hidden) {
        set('waiting')
        return
      }
      if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) {
        set('absent')
        return
      }
      const id = seq
      set('loading')
      try {
        const camera = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: front ? 'user' : 'environment' },
            width: { ideal: 2560 },
            height: { ideal: 1920 },
          },
          audio: false,
        })
        if (id !== seq) {
          camera.getTracks().forEach((track) => track.stop())
          return
        }
        stream = camera
        for (const track of stream.getVideoTracks()) {
          track.onended = () => {
            if (id === seq) {
              stop()
              set('waiting')
            }
          }
        }
        target.srcObject = stream
        await target.play()
        if (id === seq) set('ready')
      } catch (err) {
        if (id !== seq) return
        stop()
        const why = (err as Error).name
        set(
          why === 'NotAllowedError' || why === 'SecurityError'
            ? 'denied'
            : why === 'NotFoundError'
              ? 'absent'
              : 'error',
        )
      }
    }
    const hide = () => {
      stop()
      set('waiting')
    }
    const visibility = () => (document.hidden ? hide() : void start())
    const resume = (ev: PageTransitionEvent) => {
      if (ev.persisted) void start()
    }
    // Defer one turn so development's Strict Mode won't request a second stream.
    const init = setTimeout(start, 0)
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pagehide', hide)
    window.addEventListener('pageshow', resume)
    return () => {
      clearTimeout(init)
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', resume)
      stop()
    }
  }, [retry, front])
  return { video, status, reset, front, flip: () => setFront((v) => !v) }
}

export function mask(points: Point[]): CSSProperties {
  const maskImage = points
    .map(
      ({ x, y }) =>
        'radial-gradient(circle at ' + x * 100 + '% ' + y * 100 + '%, black 0,black 42px,transparent 88px)',
    )
    .join(',')
  return { maskImage, WebkitMaskImage: maskImage }
}
function sound() {
  if (!getSound()) return
  try {
    const ctx = new AudioContext()
    const amp = ctx.createGain(),
      osc = ctx.createOscillator()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(1150, ctx.currentTime)
    osc.frequency.exponentialRampToValueAtTime(130, ctx.currentTime + 0.06)
    amp.gain.setValueAtTime(0.14, ctx.currentTime)
    amp.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.085)
    osc.connect(amp).connect(ctx.destination)
    osc.onended = () => void ctx.close()
    osc.start()
    osc.stop(ctx.currentTime + 0.09)
  } catch {
    /* Silent capture is always available. */
  }
}

export function CameraView({
  collection,
  topic,
  onCapture,
  close,
  initialRatio,
  initialFacing,
  referenceId,
}: {
  collection?: Collection
  topic?: string
  onCapture: (draft: Draft, ratio: number, referenceId?: string) => void
  close: () => void
  initialRatio?: number
  initialFacing?: Facing
  referenceId?: string
}) {
  const app = useApp()
  const { video, status, reset, flip, front } = useCamera(
    initialFacing ?? (collection && reference(collection).facing),
  )
  const book = collection?.book
  const [refId, setRef] = useState(referenceId || book?.baseId)
  const base = collection && (collection.frames.find((f) => f.id === refId) || reference(collection))
  const [sheet, show] = useState<'reference' | 'tools' | 'points'>()
  const [points, setPoints] = useState<Point[]>([])
  const [saving, setSaving] = useState(false)
  const [mode, setMode] = useState<GhostMode>(book?.mode ?? 'full')
  const [opacity, setOpacity] = useState(book?.opacity ?? 35)
  const [grid, setGrid] = useState(false)
  const [see, setSee] = useState(false)
  const [memoVisible, setMemoVisible] = useState(true)
  const [ratio, setRatio] = useState(book?.ratio || initialRatio || 3 / 4)
  const [delay, setDelay] = useState(0)
  const [count, setCount] = useState(0)
  const [taking, take] = useState(false)
  const [error, setError] = useState('')
  const [busyLong, setBusyLong] = useState(false)
  const firstTouch = useRef<number>(0)
  const lock = useRef(false)
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const ready = status === 'ready'
  const prefs = useLatest({ opacity, mode })
  useEffect(() => {
    if (!book) return
    const key = book.id,
      initial = { opacity: book.opacity, mode: book.mode }
    return () => {
      const settings = prefs.current
      if (initial.mode !== settings.mode || initial.opacity !== settings.opacity) void dbPrefs(key, settings)
    }
  }, [book?.id, prefs])
  useEffect(() => {
    if (!ready) {
      setCount(0)
      setSee(false)
    }
    setBusyLong(false)
    const timer = setTimeout(() => setBusyLong(true), 6000)
    return () => clearTimeout(timer)
  }, [status, ready])
  useEffect(() => {
    const timer = setTimeout(() => setMemoVisible(false), 4000)
    return () => clearTimeout(timer)
  }, [ready])
  const shoot = async () => {
    if (!ready || lock.current || !video.current) return
    lock.current = true
    take(true)
    setError('')
    try {
      sound()
      const draft = await grab(video.current)
      if (mounted.current) onCapture({ ...draft, facing: front ? 'user' : 'environment' }, ratio, base?.id)
    } catch (e) {
      setError(failure(e))
      take(false)
    } finally {
      lock.current = false
    }
  }
  const capture = useLatest(shoot)
  useEffect(() => {
    if (!count) return
    const timer = setTimeout(() => {
      setCount(count - 1)
      if (count === 1) void capture.current()
    }, 1000)
    return () => clearTimeout(timer)
  }, [count, capture])
  const changeMode = (v: GhostMode) => {
    if (v === 'local' && !book?.anchors.length) {
      setPoints([])
      setError('')
      show('points')
      return
    }
    setSee(false)
    setError('')
    setMode(v)
  }
  const isLocal = mode === 'local' && !see && book?.anchors.length
  const fallback = status !== 'loading' && status !== 'ready' ? messages[status] : undefined
  const importPhoto = () => app.importPhoto(book, topic, base?.id)
  return (
    <main className="camera-page" style={{ '--ratio': ratio } as CSSProperties}>
      <div className="camera-body">
        <header className="camera-bar">
          <IconButton label="关闭相机" disabled={taking} onClick={close}>
            <X />
          </IconButton>
          <span>{book?.title || topic || '第一张照片'}</span>
          <div>
            {book?.memo && (
              <IconButton label="机位笔记" onClick={() => setMemoVisible(!memoVisible)}>
                <MapPin />
              </IconButton>
            )}
            <IconButton label="拍摄设置" disabled={!!count} onClick={() => show('tools')}>
              <Ellipsis />
            </IconButton>
          </div>
        </header>
        <div className="camera-stage">
          <div
            className="viewfinder"
            onPointerDown={(e) => {
              if (!base || !ready || count) return
              e.currentTarget.setPointerCapture(e.pointerId)
              setSee(true)
            }}
            onLostPointerCapture={() => setSee(false)}
            onPointerCancel={() => setSee(false)}
            onPointerUp={() => setSee(false)}
            onContextMenu={(e) => e.preventDefault()}
          >
            <video ref={video} muted autoPlay playsInline />
            {base && ready && (see || mode !== 'none') && (
              <Picture
                frame={base}
                className="ghost"
                style={{ opacity: see ? 1 : opacity / 100, ...(isLocal ? mask(book!.anchors) : {}) }}
              />
            )}
            {grid && ready && !see && <div className="grid-lines" />}
            {isLocal && ready && <Targets points={book!.anchors} />}
            {book?.memo && ready && memoVisible && !see && <div className="camera-note">{book.memo}</div>}
            {see && base && (
              <div className="camera-note">
                {dateText(base.at)}　{clockText(base.at)}
              </div>
            )}
            {taking && <div className="flash" />}
          </div>
          {count > 0 && (
            <span className="countdown" aria-live="polite">
              {count}
            </span>
          )}
          {status === 'loading' && (
            <div className="camera-info">
              <Busy label="正在开启相机…" />
              <p>请允许相机权限，照片仅保存在本机。</p>
              {busyLong && (
                <button className="btn secondary" onClick={importPhoto}>
                  <ImagePlus />
                  从相册导入
                </button>
              )}
            </div>
          )}
          {fallback && (
            <div className="camera-info" role="status">
              <Aperture size={42} />
              <h2>{fallback[0]}</h2>
              <p>{fallback[1]}</p>
              <button className="btn light" onClick={importPhoto}>
                <ImagePlus />
                从相册导入
              </button>
              <button className="text-btn" onClick={reset}>
                <RefreshCcw />
                重新开启相机
              </button>
            </div>
          )}
        </div>
        <div className="camera-controls">
          {error && !sheet && (
            <button className="camera-error" role="alert" onClick={() => setError('')}>
              <CircleAlert />
              {error}
              <X />
            </button>
          )}
          {base && ready ? (
            <div className="ghost-controls">
              <div className="ghost-modes">
                <button onClick={() => show('reference')}>
                  {base.id === book?.baseId ? '基准照' : base.at.slice(5, 10).replace('-', '.')}
                </button>
                <i />
                {(['full', 'local', 'none'] as const).map((v) => (
                  <button key={v} aria-pressed={mode === v} onClick={() => changeMode(v)}>
                    {{ full: '全图', local: '局部', none: '关闭' }[v]}
                  </button>
                ))}
                <IconButton label="查看参考图" aria-pressed={see} onClick={() => setSee(!see)}>
                  <Eye />
                </IconButton>
              </div>
              <div className={'opacity-rail ' + (mode === 'none' ? 'inactive' : '')}>
                <span>淡</span>
                <div>
                  <input
                    type="range"
                    min="0"
                    max="85"
                    step="1"
                    aria-label="残影浓度"
                    disabled={mode === 'none'}
                    value={opacity}
                    onDoubleClick={() => setOpacity(35)}
                    onPointerDown={(e) => {
                      if (e.timeStamp - firstTouch.current < 340) setOpacity(35)
                      firstTouch.current = e.timeStamp
                    }}
                    onChange={(e) => setOpacity(Number(e.target.value))}
                  />
                  <span>{opacity}%</span>
                </div>
                <span>浓</span>
              </div>
            </div>
          ) : ready ? (
            <p className="camera-tip">记住这个角度，下次就能对齐重拍。</p>
          ) : null}
          <div className="shutter-bar">
            <IconButton label="从相册导入照片" onClick={importPhoto} disabled={!!count || taking}>
              <ImagePlus />
            </IconButton>
            <button
              className="shutter"
              disabled={!ready || taking}
              aria-label={count ? '取消倒计时' : '拍摄'}
              onClick={() => (count ? setCount(0) : delay ? setCount(delay) : void shoot())}
            >
              <span />
            </button>
            <IconButton label="切换前后摄像头" disabled={!!count || taking} onClick={flip}>
              <RefreshCcw />
            </IconButton>
          </div>
          <div className="camera-status">
            {front ? '前置' : '后置'} · {ratio > 1 ? '4:3' : '3:4'}
            {delay ? ' · ' + delay + 's' : ''}
          </div>
        </div>
      </div>
      {sheet === 'reference' && collection && base && (
        <Sheet title="选择参考照片" close={() => show(undefined)}>
          <p className="hint">默认使用本书的基准照。临时切换的参考图将用于这次拍摄和拍后微调。</p>
          <PhotoPicker
            collection={{ ...collection, book: { ...collection.book, look: 'original' } }}
            value={base.id}
            select={(id) => {
              setRef(id)
              show(undefined)
            }}
          />
          <div className="actions">
            <button
              className="btn secondary"
              onClick={() => {
                setRef(book?.baseId)
                show(undefined)
              }}
            >
              <Focus />
              基准照
            </button>
            <button
              className="btn secondary"
              onClick={() => {
                setRef(collection.frames.at(-1)?.id)
                show(undefined)
              }}
            >
              上一张
            </button>
          </div>
        </Sheet>
      )}
      {sheet === 'points' && collection && book && (
        <Sheet
          title="标记参考点"
          close={() => {
            show(undefined)
            setError('')
          }}
          locked={saving}
        >
          <MarkPoints points={points} onChange={setPoints} ratio={book.ratio}>
            <Picture frame={reference(collection)} />
          </MarkPoints>
          <p className="hint">在基准照片上选一至两处不易移动的景物。以后只在这些位置附近显示残影。</p>
          <ErrorLine error={error} />
          <button
            className="btn primary full"
            disabled={saving || !points.length}
            onClick={async () => {
              setSaving(true)
              try {
                await updateBook(book.id, { anchors: points, mode: 'local' })
                setMode('local')
                setSee(false)
                show(undefined)
              } catch (err) {
                setError(failure(err))
              } finally {
                setSaving(false)
              }
            }}
          >
            使用局部残影
          </button>
        </Sheet>
      )}
      {sheet === 'tools' && (
        <Sheet title="拍摄设置" close={() => show(undefined)}>
          <div className="field-row">
            <span>画幅</span>
            <div className="segmented">
              {[3 / 4, 4 / 3].map((n) => (
                <button key={n} disabled={!!book} aria-pressed={ratio === n} onClick={() => setRatio(n)}>
                  {n < 1 ? '3:4 竖' : '4:3 横'}
                </button>
              ))}
            </div>
          </div>
          {book && <p className="hint">本书的画幅由第一张照片确定。</p>}
          <div className="field-row">
            <span>
              <Timer />
              定时拍摄
            </span>
            <div className="segmented">
              {[0, 3, 10].map((n) => (
                <button key={n} aria-pressed={delay === n} onClick={() => setDelay(n)}>
                  {n ? n + ' 秒' : '关'}
                </button>
              ))}
            </div>
          </div>
          <button className="row" aria-pressed={grid} onClick={() => setGrid(!grid)}>
            <Grid3X3 />
            <span>辅助网格</span>
            <i className={'toggle ' + (grid ? 'checked' : '')} />
          </button>
          {base && (
            <button
              className="row"
              onClick={() => {
                setOpacity(35)
                setMode(book?.anchors.length ? 'local' : 'full')
                show(undefined)
              }}
            >
              <RotateCcw />
              恢复默认残影
            </button>
          )}
          <p className="hint">按住取景区域可查看参考照片，松手恢复。保存的照片不会带有网格和残影。</p>
        </Sheet>
      )}
    </main>
  )
}

async function dbPrefs(id: string, prefs: { opacity: number; mode: GhostMode }) {
  try {
    await updateBook(id, prefs)
  } catch {
    /* Preferences should never block capture. */
  }
}
