import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { anchorAdvice } from './assistance'
import { clamp, neutral, type Adjustment, type Point } from './model'
import { placement } from './geometry'

export function Targets({ points }: { points: Point[] }) {
  return points.map((p, i) => (
    <span key={i} aria-hidden className="target" style={{ left: p.x * 100 + '%', top: p.y * 100 + '%' }}>
      <i />
    </span>
  ))
}

type Gesture = { id: number; index: number; down: Point; moved: boolean }
export function PointLayer({
  points,
  change,
  adjust = neutral,
  advise,
}: {
  points: Point[]
  change: (p: Point[]) => void
  adjust?: Adjustment
  advise: (text: string) => void
}) {
  const layer = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    advise('')
    if (!points.length) return
    // Check only after releasing the point, never on the pointer-move path.
    const timer = window.setTimeout(() => {
      const node = layer.current
      const pic = node?.parentElement?.querySelector<HTMLImageElement>('img')
      if (!node || !pic?.naturalWidth || !node.clientHeight) return
      try {
        advise(anchorAdvice(pic, node.clientWidth / node.clientHeight, adjust, points))
      } catch {
        /* A placement can still be used for manual matching. */
      }
    }, 90)
    return () => clearTimeout(timer)
  }, [points, adjust, advise])
  const glass = useRef<HTMLCanvasElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const [cursor, place] = useState<Point>()
  const inspect = (e: PointerEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const x = clamp((e.clientX - rect.left) / rect.width, 0, 1)
    const y = clamp((e.clientY - rect.top) / rect.height, 0, 1)
    const pic = e.currentTarget.parentElement?.querySelector<HTMLImageElement>('img')
    const ctx = glass.current?.getContext('2d')
    if (pic?.naturalWidth && ctx) {
      const p = placement(pic.naturalWidth, pic.naturalHeight, rect.width, rect.height, adjust)
      const scale = 5
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.fillStyle = '#1a221e'
      ctx.fillRect(0, 0, 192, 192)
      ctx.translate(96, 96)
      ctx.scale(scale, scale)
      ctx.translate(-x * rect.width, -y * rect.height)
      ctx.beginPath()
      ctx.save()
      ctx.rect(0, 0, rect.width, rect.height)
      ctx.clip()
      ctx.translate(p.cx, p.cy)
      ctx.rotate(p.rad)
      ctx.drawImage(pic, -p.w / 2, -p.h / 2, p.w, p.h)
      ctx.restore()
    }
    return { x, y }
  }
  const begin = (e: PointerEvent<HTMLButtonElement>) => {
    if (!e.isPrimary || e.button !== 0) return
    const p = inspect(e)
    const r = e.currentTarget.getBoundingClientRect()
    const index = points.findIndex((a) => Math.hypot((a.x - p.x) * r.width, (a.y - p.y) * r.height) < 22)
    e.currentTarget.setPointerCapture(e.pointerId)
    gesture.current = { id: e.pointerId, index, down: { x: e.clientX, y: e.clientY }, moved: false }
    place(p)
  }
  const move = (e: PointerEvent<HTMLButtonElement>) => {
    const g = gesture.current
    if (g?.id !== e.pointerId) return
    if (Math.hypot(e.clientX - g.down.x, e.clientY - g.down.y) > 3) g.moved = true
    place(inspect(e))
  }
  const end = (e: PointerEvent<HTMLButtonElement>) => {
    if (gesture.current?.id !== e.pointerId) return
    gesture.current = null
    place(undefined)
  }
  const finish = (e: PointerEvent<HTMLButtonElement>) => {
    const g = gesture.current
    if (!g || g.id !== e.pointerId) return
    const next = inspect(e)
    if (g.index < 0) change([...points.slice(-1), next])
    else if (g.moved) change(points.map((p, i) => (i === g.index ? next : p)))
    else change(points.filter((_, i) => i !== g.index))
    end(e)
  }
  const selected = gesture.current?.index
  const preview = cursor
    ? selected != null && selected >= 0
      ? points.map((p, i) => (i === selected ? cursor : p))
      : [...points.slice(-1), cursor]
    : points
  return (
    <button
      type="button"
      ref={layer}
      aria-label="在参考图上标记位置"
      className="point-layer"
      onPointerDown={begin}
      onPointerMove={move}
      onPointerUp={finish}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          change(points.length === 2 ? [] : [...points, { x: points.length === 1 ? 0.75 : 0.25, y: 0.5 }])
        }
      }}
    >
      <Targets points={preview} />
      <span
        hidden={!cursor}
        className="focus-glass"
        style={{
          left: cursor && cursor.x > 0.5 ? 10 : 'auto',
          right: cursor && cursor.x > 0.5 ? 'auto' : 10,
        }}
      >
        <canvas ref={glass} width={192} height={192} />
        <i />
      </span>
    </button>
  )
}
