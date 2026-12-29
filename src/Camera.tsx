import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import {
  Aperture,
  CircleAlert,
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  Focus,
  Grid3X3,
  ImagePlus,
  MapPin,
  RefreshCcw,
  RotateCcw,
  Timer,
  X,
  SlidersHorizontal,
  Scan,
  Square,
  SwitchCamera,
  MoveVertical,
  Smartphone,
  CalendarDays,
  ChevronRight,
  CircleStop,
} from 'lucide-react'
import {
  type Collection,
  type Draft,
  type Point,
  type Facing,
  type OverlayPrefs,
  type OverlayStyle,
  dateText,
  reference,
  clockText,
  updateBook,
  failure,
  clamp,
  overlayPrefs,
  localTime,
  dayCount,
} from './model'
import { Busy, IconButton, Picture, PhotoPicker, Sheet, useApp, useLatest, MarkPoints, ErrorLine } from './ui'
import { getSound } from './Panels'
import { grab } from './imaging'
import { useCamera, recallCamera, canShoot } from './cameraStream'
import { GhostModes, GhostLayer, LivePoints } from './Ghost'

const messages = {
  denied: [
    '相机权限未开启',
    '在 Safari 的网页菜单中打开「网站设置」，允许使用相机后重试。也可以直接导入照片。',
  ],
  absent: ['暂时没有可用的相机', '请用 Safari 或 Chrome 打开安全链接，或从相册选一张照片。'],
  waiting: ['相机已暂停', '准备好取景时，重新开启相机。'],
  error: ['相机暂时无法启动', '关闭其他正在使用相机的应用后重试，或先从相册导入。'],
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

function overlayChanges({ style, opacity, assist }: OverlayPrefs) {
  return {
    mode: style === 'outline' ? ('full' as const) : style,
    outline: style === 'outline',
    opacity,
    assist,
  }
}

export function CameraView({
  collection,
  topic,
  onCapture,
  close,
  initialRatio,
  initialFacing,
  initialDevice,
  referenceId,
  initialOverlay,
}: {
  collection?: Collection
  topic?: string
  onCapture: (draft: Draft, ratio: number, referenceId?: string) => void
  close: () => void
  initialRatio?: number
  initialFacing?: Facing
  initialDevice?: string
  referenceId?: string
  initialOverlay?: OverlayPrefs
}) {
  const app = useApp()
  const book = collection?.book
  const [start] = useState(() =>
    initialFacing
      ? { facing: initialFacing, deviceId: initialDevice }
      : (recallCamera(book?.id) ?? {
          facing: (collection && reference(collection).facing) || ('environment' as const),
        }),
  )
  const {
    video,
    status,
    reset,
    flip,
    front,
    actual,
    size,
    alternatives,
    select,
    fallback: changedLens,
    recovering,
  } = useCamera(start)
  const [refId, setRef] = useState(referenceId || book?.baseId)
  const base = collection && (collection.frames.find((f) => f.id === refId) || reference(collection))
  const [sheet, show] = useState<'reference' | 'tools' | 'points' | 'lenses' | 'memo'>()
  const [points, setPoints] = useState<Point[]>([])
  const [saving, setSaving] = useState(false)
  const initial = initialOverlay ?? overlayPrefs(book)
  const [mode, setMode] = useState<OverlayStyle>(initial.style)
  const [opacity, setOpacity] = useState(initial.opacity)
  const [assist, setAssist] = useState(initial.assist)
  const [grid, setGrid] = useState(false)
  const [see, setSee] = useState(false)
  const [ratio, setRatio] = useState(
    () =>
      book?.ratio ||
      initialRatio ||
      (matchMedia('(orientation: landscape) and (max-height:580px)').matches ? 4 / 3 : 3 / 4),
  )
  const chosen = useRef(!!book || !!initialRatio)
  const chooseRatio = (n: number) => {
    chosen.current = true
    setRatio(n)
  }
  useEffect(() => {
    const media = matchMedia('(orientation: landscape) and (max-height:580px)')
    const turn = () => {
      if (!chosen.current) {
        setCount(0)
        setRatio(media.matches ? 4 / 3 : 3 / 4)
      }
    }
    media.addEventListener('change', turn)
    return () => media.removeEventListener('change', turn)
  }, [])
  const [delay, setDelay] = useState(0)
  const [count, setCount] = useState(0)
  const [taking, take] = useState(false)
  const [error, setError] = useState('')
  const [busyLong, setBusyLong] = useState(false)
  const [sliding, slide] = useState(false)
  const drag = useRef<{ pointer: number; y: number; opacity: number; moved: boolean } | null>(null)
  const lock = useRef(false)
  const mounted = useRef(false)
  const ready = status === 'ready'
  const frozen = taking || count > 0
  const settings = { opacity, style: mode, assist }
  const prefs = useLatest(settings)
  const key = book?.id
  useEffect(() => {
    mounted.current = true
    if (!key)
      return () => {
        mounted.current = false
      }
    const initial = overlayPrefs(book)
    return () => {
      mounted.current = false
      const next = prefs.current
      if (initial.style !== next.style || initial.opacity !== next.opacity || initial.assist !== next.assist)
        void updateBook(key, overlayChanges(next)).catch(() => {})
    }
  }, [key, prefs])
  const clearPeek = () => {
    drag.current = null
    setSee(false)
    slide(false)
  }
  useEffect(() => {
    if (!ready) {
      setCount(0)
      clearPeek()
    }
    setBusyLong(false)
    if (status !== 'loading') return
    const timer = setTimeout(() => setBusyLong(true), 5400)
    return () => clearTimeout(timer)
  }, [status, ready])
  useEffect(() => {
    const cancel = () => {
      setCount(0)
      clearPeek()
    }
    window.addEventListener('pagehide', cancel)
    document.addEventListener('visibilitychange', cancel)
    return () => {
      window.removeEventListener('pagehide', cancel)
      document.removeEventListener('visibilitychange', cancel)
    }
  }, [])
  const shoot = async () => {
    const node = video.current
    if (!ready || lock.current || !node || sheet || !canShoot(node)) return
    lock.current = true
    take(true)
    clearPeek()
    setError('')
    try {
      sound()
      const draft = await grab(node)
      if (mounted.current)
        onCapture(
          { ...draft, facing: actual.facing, deviceId: actual.deviceId, overlay: settings },
          ratio,
          base?.id,
        )
    } catch (err) {
      if (mounted.current) {
        setError(failure(err))
        take(false)
      }
    } finally {
      lock.current = false
    }
  }
  const capture = useLatest(shoot)
  useEffect(() => {
    if (!count || !ready) return
    const timer = setTimeout(() => {
      setCount(count - 1)
      if (count === 1) void capture.current()
    }, 1000)
    return () => clearTimeout(timer)
  }, [count, ready, capture])
  const changeMode = (v: OverlayStyle) => {
    clearPeek()
    setError('')
    if (v === 'local' && !book?.anchors.length) {
      setPoints([])
      show('points')
    } else setMode(v)
  }
  const pointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!e.isPrimary || !base || !ready || frozen || e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { pointer: e.pointerId, y: e.clientY, opacity, moved: false }
    setSee(true)
  }
  const pointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.pointer !== e.pointerId || mode === 'none') return
    const delta = d.y - e.clientY
    if (!d.moved && Math.abs(delta) < 10) return
    d.moved = true
    slide(true)
    setSee(false)
    setOpacity(clamp(Math.round(d.opacity + delta / 2), 0, 85))
  }
  const end = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointer === e.pointerId) clearPeek()
  }
  const fallback = status !== 'loading' && !ready ? messages[status] : undefined
  const importPhoto = () => app.importPhoto(book, topic, base?.id)
  const today = localTime()
  const refLabel = base?.id === book?.baseId ? '基准照' : base?.at.slice(5, 10).replace('-', '.')
  const local = mode === 'local' && book?.anchors.length && !see
  const ratioName = ratio > 1 ? '4:3' : '3:4'
  const lensName = front ? '前置' : '后置'
  const days = base ? dayCount(base.at, today) : 0
  const tools = (
    <IconButton
      label="拍摄设置"
      disabled={frozen}
      onClick={() => {
        clearPeek()
        show('tools')
      }}
    >
      <SlidersHorizontal />
      {delay > 0 && <span className="timer-count">{delay}s</span>}
    </IconButton>
  )
  return (
    <main
      className={
        'camera-page' + (ratio > 1 ? ' wide-book' : '') + (base ? ' has-base' : '') + (ready ? ' ready' : '')
      }
      style={{ '--ratio': ratio } as CSSProperties}
    >
      <div className="camera-body" inert={!!sheet} aria-hidden={sheet ? true : undefined}>
        <header className="camera-bar">
          <IconButton label="关闭相机" disabled={taking} onClick={close}>
            <X />
          </IconButton>
          {base ? (
            <button
              className="reference-link"
              aria-label={refLabel}
              disabled={frozen}
              onClick={() => {
                clearPeek()
                show('reference')
              }}
            >
              <Picture frame={base} small />
              <span>
                <strong>{book?.title}</strong>
                <small>
                  {base.id === book?.baseId ? '基准照' : '参考照'} · {dateText(base.at)}
                </small>
              </span>
              <ChevronDown />
            </button>
          ) : (
            <div className="camera-name">
              <strong>{topic || '第一张照片'}</strong>
            </div>
          )}
          <div className="camera-shortcuts">
            {book?.memo ? (
              <IconButton label="机位笔记" disabled={frozen} onClick={() => show('memo')}>
                <MapPin />
              </IconButton>
            ) : (
              <IconButton
                label="切换网格"
                disabled={frozen}
                aria-pressed={grid}
                onClick={() => setGrid(!grid)}
              >
                <Grid3X3 />
              </IconButton>
            )}
            {tools}
          </div>
        </header>
        <div className="camera-stage">
          {ready && (
            <div className="stage-dates" aria-hidden>
              {base ? (
                <>
                  <span>{dateText(base.at)}</span>
                  <i />
                  {days ? '相隔 ' + days + ' 天' : '同一天'}
                  <i />
                  <span>{dateText(today)}</span>
                </>
              ) : (
                <>
                  <CalendarDays />
                  <span>{dateText(today)}</span>
                  <i />
                  <span>STILL HERE</span>
                </>
              )}
            </div>
          )}
          <div
            className="viewfinder"
            onPointerDown={pointerDown}
            onPointerMove={pointerMove}
            onPointerUp={end}
            onPointerCancel={end}
            onLostPointerCapture={end}
            onContextMenu={(e) => e.preventDefault()}
          >
            <video ref={video} muted autoPlay playsInline disablePictureInPicture />
            {base && ready && (
              <GhostLayer frame={base} mode={mode} points={book?.anchors ?? []} opacity={opacity} see={see} />
            )}
            {grid && ready && !see && <div className="grid-lines" />}
            {local && base && ready && book && (
              <LivePoints
                key={base.id}
                video={video}
                frame={base}
                ratio={ratio}
                points={book.anchors}
                assist={assist}
                paused={!!sheet || frozen || sliding}
              />
            )}
            {ready && (
              <div className="crop-corners" aria-hidden>
                <i />
                <i />
                <i />
                <i />
              </div>
            )}
            {see && base && (
              <div className="camera-note">
                {base.id === book?.baseId ? '基准照' : '参考照'}　{dateText(base.at)}　{clockText(base.at)}
              </div>
            )}
            {sliding && (
              <div className="camera-note drag-level">
                <MoveVertical />
                残影 {opacity}%
              </div>
            )}
            {taking && <div className="flash" />}
            {count > 0 && (
              <span className="countdown" aria-live="polite">
                {count}
              </span>
            )}
          </div>
          {ready && (
            <div className="stage-foot">
              {book?.memo ? (
                <button onClick={() => show('memo')} disabled={frozen}>
                  <MapPin />
                  <span>{book.memo}</span>
                  <ChevronRight />
                </button>
              ) : (
                <span>
                  <Smartphone />
                  横过手机，取景画面会更大
                </span>
              )}
            </div>
          )}
          {status === 'loading' && (
            <div className="camera-info">
              <Busy label={recovering ? '正在恢复取景…' : '正在开启相机…'} />
              {!recovering && <p>请允许相机权限，照片仅保存在本机。</p>}
              {busyLong && (
                <>
                  <button className="btn secondary" onClick={importPhoto}>
                    <ImagePlus />
                    从相册导入
                  </button>
                  <button className="text-btn" onClick={reset}>
                    <RefreshCcw />
                    重新开启相机
                  </button>
                </>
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
                <GhostModes mode={mode} select={changeMode} disabled={frozen} />
                <IconButton
                  label="查看参考图"
                  aria-pressed={see}
                  disabled={frozen}
                  onClick={() => setSee(!see)}
                >
                  {see ? <EyeOff /> : <Eye />}
                </IconButton>
              </div>
              <div className={'opacity-rail' + (mode === 'none' ? ' inactive' : '')}>
                <span>残影</span>
                <div style={{ '--level': (opacity / 85) * 100 + '%' } as CSSProperties}>
                  <input
                    type="range"
                    min="0"
                    max="85"
                    step="1"
                    aria-label="残影浓度"
                    aria-valuetext={opacity + '%'}
                    disabled={mode === 'none' || frozen}
                    value={opacity}
                    onDoubleClick={() => setOpacity(35)}
                    onChange={(e) => {
                      setSee(false)
                      setOpacity(Number(e.target.value))
                    }}
                  />
                </div>
                <button
                  disabled={mode === 'none' || frozen}
                  aria-label="恢复到 35%"
                  onClick={() => {
                    setSee(false)
                    setOpacity(35)
                  }}
                >
                  {opacity}%
                </button>
              </div>
            </div>
          ) : ready ? (
            <div className="first-controls">
              <div className="ratio-bar" role="group" aria-label="画幅">
                {[3 / 4, 4 / 3].map((n) => (
                  <button
                    key={n}
                    aria-label={n < 1 ? '竖幅' : '横幅'}
                    disabled={frozen}
                    aria-pressed={n === ratio}
                    onClick={() => chooseRatio(n)}
                  >
                    <Square />
                    {n < 1 ? '3:4' : '4:3'}
                  </button>
                ))}
              </div>
              <span className="camera-tip">拍下第一张，记住这个角度</span>
            </div>
          ) : null}
          <div className="shutter-bar">
            <IconButton label="从相册导入照片" onClick={importPhoto} disabled={frozen}>
              <ImagePlus />
            </IconButton>
            <button
              className={'shutter' + (count ? ' counting' : '')}
              disabled={!ready || taking}
              aria-label={count ? '取消倒计时' : '拍摄'}
              onClick={() => {
                clearPeek()
                if (count) setCount(0)
                else if (delay) setCount(delay)
                else void shoot()
              }}
            >
              <span>{count > 0 && <CircleStop />}</span>
            </button>
            <IconButton
              label="切换前后摄像头"
              disabled={frozen}
              onClick={() => {
                clearPeek()
                flip()
              }}
            >
              <RefreshCcw />
            </IconButton>
          </div>
          <div className="camera-status">
            {count ? (
              '轻触快门取消'
            ) : (
              <>
                <span>
                  {lensName} · {ratioName}
                  {delay ? ' · ' + delay + 's' : ''}
                </span>
                {ready && (
                  <span>
                    {changedLens
                      ? '镜头已切换'
                      : base
                        ? mode === 'none'
                          ? '按住看参考照'
                          : '按住对照 · 上下滑调浓度'
                        : size}
                  </span>
                )}
              </>
            )}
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
          <p className="hint">在基准照上标记一到两处固定的转角。尽量离边缘远一点，避开树叶或重复的格纹。</p>
          <ErrorLine error={error} />
          <button
            className="btn primary full"
            disabled={saving || !points.length}
            onClick={async () => {
              setSaving(true)
              try {
                await updateBook(book.id, { anchors: points, mode: 'local', outline: false })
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

      {sheet === 'memo' && book && (
        <Sheet title="机位笔记" close={() => show(undefined)}>
          <div className="place-note">
            <Picture frame={reference(collection!)} />
            <p>{book.memo}</p>
          </div>
          <p className="hint">回到上次的高度和距离，先重合近处，再检查远景。</p>
        </Sheet>
      )}
      {sheet === 'lenses' && (
        <Sheet title="选择镜头" close={() => show(undefined)}>
          {alternatives?.map((d, i) => (
            <button
              className="row lens-option"
              key={d.id}
              aria-pressed={actual.deviceId === d.id}
              onClick={() => {
                show(undefined)
                if (actual.deviceId !== d.id) select(d.id)
              }}
            >
              <small>{String(i + 1).padStart(2, '0')}</small>
              <span>{d.label}</span>
              {actual.deviceId === d.id && <Check />}
            </button>
          ))}
          <p className="hint">仅列出浏览器提供的镜头。保存照片后，本设备会为这本摄影书记住所用镜头。</p>
        </Sheet>
      )}
      {sheet === 'tools' && (
        <Sheet title="拍摄设置" close={() => show(undefined)}>
          {ready && (
            <button disabled={!alternatives} className="camera-detail row" onClick={() => show('lenses')}>
              <SwitchCamera />
              <span>
                {alternatives?.find((d) => d.id === actual.deviceId)?.label || lensName + '镜头'}
                <small>视频画面　{size}</small>
              </span>
              {alternatives && <ChevronRight />}
            </button>
          )}
          {changedLens && <p className="hint">上次的镜头不可用，已换用当前可用镜头。</p>}
          <div className="field-row">
            <span>画幅</span>
            <div className="segmented">
              {[3 / 4, 4 / 3].map((n) => (
                <button key={n} disabled={!!book} aria-pressed={ratio === n} onClick={() => chooseRatio(n)}>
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
            <>
              <button className="row" aria-pressed={assist} onClick={() => setAssist(!assist)}>
                <Scan />
                <span>参考点跟随</span>
                <i className={'toggle ' + (assist ? 'checked' : '')} />
              </button>
              <p className="hint">
                「局部」会在手机上寻找相似的转角。让白色小圆靠近十字，再目测确认。光线、遮挡或重复纹理都可能影响判断。
              </p>
              <button
                className="row"
                onClick={() => {
                  setPoints(book?.anchors ?? [])
                  show('points')
                }}
              >
                <Focus />
                <span>标记参考点</span>
                <ChevronRight />
              </button>
            </>
          )}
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
              <span>恢复默认残影</span>
            </button>
          )}
          <p className="hint">
            {base
              ? '按住看参考照，上下滑动调浓度。轮廓适合光线不同的场景。'
              : '第一张保存的照片会成为基准照。'}
            网格和残影不会出现在成片里。
          </p>
        </Sheet>
      )}
    </main>
  )
}
