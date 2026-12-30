import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { clamp, type Point } from './model'
import { Picture, useObjectURL } from './ui'
import { single } from './exports'
import { label, type Photo } from './photos'

const rest = { x: 0, y: 0, k: 1 }
type Zoom = typeof rest
const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

function Detail({ photo }: { photo: Photo }) {
  const [file, set] = useState<File>()
  const url = useObjectURL(file)
  useEffect(() => {
    let active = true
    const timer = setTimeout(() => {
      single(photo.group.book, photo.frame, false)
        .then((f) => {
          if (active) set(f)
        })
        .catch(() => {})
    }, 130)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [photo])
  return url ? <img className="detail" draggable={false} alt="" src={url} /> : null
}

// Only the immediate neighbours are mounted. A gesture transforms the same
// decoded images all the way to the destination before changing selection.
export function Lightbox({
  photos,
  index,
  select,
  tap,
  dismiss,
  zoomed,
  info,
}: {
  photos: Photo[]
  index: number
  select: (photo: Photo) => void
  tap: () => void
  dismiss: () => void
  zoomed: (on: boolean) => void
  info: () => void
}) {
  const photo = photos[index]
  const el = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const pointers = useRef(new Map<number, Point>())
  const drag = useRef({ x: 0, y: 0, time: 0, start: rest, span: 0, moved: false, axis: '' })
  const [large, setLarge] = useState(false)
  const zoom = useRef(rest)
  const click = useRef(0)
  const lastTap = useRef(0)
  const slide = useRef<Animation | null>(null)
  const show = useRef(zoomed)
  useLayoutEffect(() => {
    show.current = zoomed
  })
  const clear = () => {
    clearTimeout(click.current)
    slide.current?.cancel()
    slide.current = null
    pointers.current.clear()
    if (track.current) track.current.style.transform = ''
  }
  useLayoutEffect(() => {
    zoom.current = rest
    lastTap.current = 0
    setLarge(false)
    show.current(false)
    const reset = () => {
      clear()
      apply(rest)
    }
    window.addEventListener('resize', reset)
    return () => {
      window.removeEventListener('resize', reset)
      clear()
    }
  }, [photo.frame.id])

  function apply(value: Zoom) {
    const node = el.current
    if (!node) return
    const view = node.querySelector<HTMLElement>('.in-view')
    if (!view) return
    const { clientWidth: w, clientHeight: h } = node
    const k = clamp(value.k, 1, 5)
    const ratio = photo.group.book.ratio
    const dx = Math.max(0, (Math.min(w, h * ratio) * k - w) / 2)
    const dy = Math.max(0, (Math.min(h, w / ratio) * k - h) / 2)
    const x = clamp(value.x, -dx, dx),
      y = clamp(value.y, -dy, dy)
    view.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) scale(' + k + ')'
    if (k > 1 !== zoom.current.k > 1) {
      setLarge(k > 1)
      show.current(k > 1)
    }
    zoom.current = { k, x, y }
  }
  function point(e: PointerEvent) {
    const bounds = el.current!.getBoundingClientRect()
    return { x: e.clientX - bounds.left - bounds.width / 2, y: e.clientY - bounds.top - bounds.height / 2 }
  }
  function begin(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || slide.current || pointers.current.size >= 2) return
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, point(e))
    const [a, b] = pointers.current.values()
    const mid = b ? midpoint(a, b) : a
    if (b) {
      track.current!.style.transform = ''
      clearTimeout(click.current)
    }
    drag.current = {
      ...mid,
      start: zoom.current,
      time: performance.now(),
      moved: !!b,
      axis: b ? 'zoom' : '',
      span: b ? Math.max(1, distance(a, b)) : 0,
    }
  }
  function move(e: PointerEvent) {
    if (!pointers.current.has(e.pointerId)) return
    pointers.current.set(e.pointerId, point(e))
    const [a, b] = pointers.current.values()
    const d = drag.current
    const x = a.x - d.x,
      y = a.y - d.y
    if (!d.moved && Math.hypot(x, y) < 6) return
    d.moved = true
    clearTimeout(click.current)
    if (b) {
      const mid = midpoint(a, b)
      const k = clamp((d.start.k * distance(a, b)) / d.span, 1, 5)
      apply({
        k,
        x: mid.x - ((d.x - d.start.x) * k) / d.start.k,
        y: mid.y - ((d.y - d.start.y) * k) / d.start.k,
      })
    } else if (d.axis === 'zoom' || d.start.k > 1) {
      apply({ k: d.start.k, x: d.start.x + x, y: d.start.y + y })
    } else {
      d.axis ||= Math.abs(x) > Math.abs(y) ? 'page' : 'dismiss'
      const edge = x > 0 ? index === 0 : index === photos.length - 1
      track.current!.style.transform =
        d.axis === 'page'
          ? 'translate3d(' + x * (edge ? 0.22 : 1) + 'px,0,0)'
          : 'translate3d(0,' +
            y * (y > 0 ? 0.86 : 0.28) +
            'px,0) scale(' +
            Math.max(0.78, 1 - Math.abs(y) / 1300) +
            ')'
    }
  }
  function end(e: PointerEvent) {
    if (!pointers.current.delete(e.pointerId)) return
    const [remaining] = pointers.current.values()
    const d = drag.current
    if (remaining) {
      drag.current = { ...d, ...remaining, axis: 'zoom', moved: true, start: zoom.current }
      return
    }
    const p = point(e)
    const time = performance.now()
    if (!d.moved) {
      if (lastTap.current && time - lastTap.current < 280) {
        clearTimeout(click.current)
        lastTap.current = 0
        apply(large ? rest : { k: 2.4, x: -p.x * 1.4, y: -p.y * 1.4 })
      } else {
        lastTap.current = time
        click.current = window.setTimeout(() => (large ? apply(rest) : tap()), 280)
      }
      return
    }
    lastTap.current = 0
    if (d.axis === 'zoom' || large) return
    const x = p.x - d.x,
      y = p.y - d.y
    if (d.axis === 'dismiss' && y > 76) {
      dismiss()
      return
    }
    if (d.axis === 'dismiss' && y < -76) {
      track.current!.style.transform = ''
      info()
      return
    }
    const width = el.current!.clientWidth
    const direction = x < 0 ? 1 : -1
    const next =
      d.axis === 'page' &&
      (Math.abs(x) > Math.min(95, width * 0.22) || (Math.abs(x) > 28 && time - d.time < 300))
        ? photos[index + direction]
        : undefined
    const node = track.current!
    const transform = next ? 'translate3d(' + -direction * (width + 12) + 'px,0,0)' : 'translate3d(0,0,0)'
    const animation = node.animate([{ transform: node.style.transform || 'none' }, { transform }], {
      duration: matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : 165,
      easing: 'cubic-bezier(.2,.6,.2,1)',
      // Keep the destination visible until React repositions its keyed node.
      fill: 'forwards',
    })
    slide.current = animation
    animation.onfinish = () => {
      if (animation !== slide.current) return
      if (next) select(next)
      else clear()
    }
  }
  const neighbours = [photos[index - 1], photo, photos[index + 1]]
  return (
    <div
      className="lightbox"
      ref={el}
      role="group"
      aria-label="照片浏览"
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={begin}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={clear}
      onLostPointerCapture={(e) => {
        if (pointers.current.has(e.pointerId)) clear()
      }}
    >
      <div className="photo-track" ref={track}>
        {neighbours.map(
          (item, i) =>
            item && (
              <div
                key={item.frame.id}
                aria-hidden={i !== 1}
                className={i === 1 ? 'in-view' : i === 0 ? 'before-view' : 'after-view'}
                style={i !== 1 ? { transform: 'none' } : undefined}
              >
                <Picture frame={item.frame} look={item.group.book.look} alt={label(item.frame)} />
                {i === 1 && large && <Detail key={photo.frame.id} photo={photo} />}
              </div>
            ),
        )}
      </div>
    </div>
  )
}

export function Filmstrip({
  photos,
  index,
  select,
}: {
  photos: Photo[]
  index: number
  select: (p: Photo) => void
}) {
  const node = useRef<HTMLDivElement>(null)
  const user = useRef(false)
  const stop = useRef(0)
  useLayoutEffect(() => {
    const strip = node.current!
    const adjust = () => {
      strip.scrollLeft = index * 32
    }
    if (!user.current) adjust()
    window.addEventListener('resize', adjust)
    return () => window.removeEventListener('resize', adjust)
  }, [index, photos])
  useEffect(() => () => clearTimeout(stop.current), [])
  const seek = () => {
    if (!user.current) return
    const at = clamp(Math.round(node.current!.scrollLeft / 32), 0, photos.length - 1)
    if (index !== at) select(photos[at])
    clearTimeout(stop.current)
    stop.current = window.setTimeout(() => {
      user.current = false
    }, 140)
  }
  return (
    <div
      className="filmstrip"
      ref={node}
      aria-label="照片胶卷"
      role="group"
      onPointerDown={() => {
        user.current = true
      }}
      onWheel={() => {
        user.current = true
      }}
      onPointerUp={seek}
      onScroll={seek}
    >
      {photos.map(({ frame, group }, i) => (
        <button
          key={frame.id}
          aria-label={'转到 ' + label(frame)}
          aria-current={index === i}
          onClick={() => {
            user.current = false
            select(photos[i])
          }}
        >
          <Picture frame={frame} look={group.book.look} hold small />
        </button>
      ))}
    </div>
  )
}
