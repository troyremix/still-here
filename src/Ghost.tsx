import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { Check, Scan } from 'lucide-react'
import { distance, stablePoints, type Match } from './alignment'
import { drawOutline, makeGuide } from './assistance'
import { canShoot, sampleStamp } from './cameraStream'
import type { Frame, OverlayStyle, Point } from './model'
import { Picture } from './ui'

function mask(points: Point[]): CSSProperties {
  const maskImage = points
    .map(
      ({ x, y }) =>
        'radial-gradient(circle at ' +
        x * 100 +
        '% ' +
        y * 100 +
        '%, black 0, black clamp(24px, 10cqw, 52px), transparent clamp(58px, 23cqw, 114px))',
    )
    .join(',')
  return { maskImage, WebkitMaskImage: maskImage }
}

function Outline({ frame, opacity, see }: { frame: Frame; opacity: number; see: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [state, set] = useState<'loading' | 'ok' | 'empty'>('loading')
  useEffect(() => {
    let running = true
    const canvas = ref.current!
    set('loading')
    drawOutline(frame, canvas)
      .then((ok) => {
        if (running) set(ok ? 'ok' : 'empty')
      })
      .catch(() => {
        if (running) set('empty')
      })
    return () => {
      running = false
    }
  }, [frame])
  return (
    <>
      <Picture
        frame={frame}
        className="ghost"
        style={{ opacity: see ? 1 : state === 'ok' ? 0 : opacity / 100 }}
      />
      <canvas
        ref={ref}
        aria-hidden
        className="outline-ghost"
        style={{ opacity: !see && state === 'ok' ? Math.pow(opacity / 100, 0.55) : 0 }}
      />
      {!see && state === 'empty' && <span className="guide-hint">轮廓太淡，先用全图对照</span>}
    </>
  )
}

export function GhostLayer({
  frame,
  mode,
  points,
  opacity,
  see = false,
}: {
  frame: Frame
  mode: OverlayStyle
  points: Point[]
  opacity: number
  see?: boolean
}) {
  if (!see && mode === 'none') return null
  if (mode === 'outline') return <Outline frame={frame} key={frame.id} opacity={opacity} see={see} />
  return (
    <Picture
      key={frame.id}
      frame={frame}
      className="ghost"
      style={{
        opacity: see ? 1 : opacity / 100,
        ...(mode === 'local' && !see && points.length ? mask(points) : {}),
      }}
    />
  )
}

export function GhostModes({
  mode,
  select,
  disabled,
  local = true,
}: {
  mode: OverlayStyle
  select: (mode: OverlayStyle) => void
  disabled?: boolean
  local?: boolean
}) {
  return (
    <div className="ghost-tabs" role="group" aria-label="残影样式">
      {(['full', 'outline', 'local', 'none'] as const).map((v) =>
        v === 'local' && !local ? null : (
          <button key={v} disabled={disabled} aria-pressed={mode === v} onClick={() => select(v)}>
            {{ full: '全图', outline: '轮廓', local: '局部', none: '关闭' }[v]}
          </button>
        ),
      )}
    </div>
  )
}

export function LivePoints({
  video,
  frame,
  ratio,
  points,
  assist,
  paused,
}: {
  video: RefObject<HTMLVideoElement | null>
  frame: Frame
  ratio: number
  points: Point[]
  assist: boolean
  paused: boolean
}) {
  const [live, show] = useState<(Point | null)[]>([])
  const [weak, setWeak] = useState(false)
  useEffect(() => {
    show([])
    setWeak(false)
    if (!assist || paused) return
    let running = true,
      timer = 0,
      cleanup: (() => void) | undefined
    let previous: (Match | null)[] = [],
      last = -1,
      sampledAt = 0
    makeGuide(frame, ratio, points)
      .then((guide) => {
        if (!running) {
          guide.dispose()
          return
        }
        cleanup = guide.dispose
        if (guide.partial) setWeak(true)
        if (!guide.useful) return
        const tick = () => {
          if (!running) return
          const node = video.current
          const same = node && sampleStamp(node) === last
          if (!node || !canShoot(node) || (same && performance.now() - sampledAt > 540)) {
            previous = []
            show((old) => (old.length ? [] : old))
          } else if (!same) {
            try {
              last = sampleStamp(node)
              sampledAt = performance.now()
              const matches = guide.locate(node)
              const visible = stablePoints(previous, matches, ratio)
              show((old) => (visible.some(Boolean) || old.some(Boolean) ? visible : old))
              previous = matches
            } catch {
              show([])
              setWeak(true)
              return
            }
          }
          timer = window.setTimeout(tick, 250)
        }
        tick()
      })
      .catch(() => {
        if (running) setWeak(true)
      })
    return () => {
      running = false
      clearTimeout(timer)
      cleanup?.()
    }
  }, [video, frame, ratio, points, assist, paused])
  const matches = paused || !assist ? [] : live
  const close = points.map((p, i) => !!matches[i] && distance(p, matches[i]!, ratio) <= 0.012)
  const total = close.filter(Boolean).length
  const locked = points.length > 0 && total === points.length
  const nearBottom = points.some(({ x, y }) => y > 0.74 && Math.abs(x - 0.5) < 0.36)
  const useTop = nearBottom && !points.some(({ x, y }) => y < 0.26 && Math.abs(x - 0.5) < 0.36)
  return (
    <>
      {points.map(({ x, y }, i) => {
        const current = matches[i]
        return (
          <div className={'guide-marker' + (close[i] ? ' matched' : '')} key={i} aria-hidden>
            <span className="target" style={{ left: x * 100 + '%', top: y * 100 + '%' }}>
              <i />
            </span>
            {current && (
              <>
                {!close[i] && (
                  <svg className="guide-link">
                    <line
                      x1={x * 100 + '%'}
                      y1={y * 100 + '%'}
                      x2={current.x * 100 + '%'}
                      y2={current.y * 100 + '%'}
                    />
                  </svg>
                )}
                <span
                  className="live-dot"
                  style={{ left: current.x * 100 + '%', top: current.y * 100 + '%' }}
                />
              </>
            )}
          </div>
        )
      })}
      {!paused && (
        <span className={'guide-hint' + (locked ? ' settled' : '') + (useTop ? ' high' : '')}>
          {locked ? <Check /> : <Scan />}
          {locked
            ? '参考点已接近'
            : weak
              ? '特征不明显，请手动对齐'
              : !assist
                ? '对齐方框里的固定景物'
                : matches.some(Boolean)
                  ? total
                    ? '已接近 ' + total + ' / ' + points.length
                    : '让圆心靠近十字'
                  : '先对齐方框里的景物'}
        </span>
      )}
    </>
  )
}
