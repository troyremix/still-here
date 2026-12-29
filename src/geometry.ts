import { type Adjustment, clamp } from './model'

// On a dense timeline WebKit may quantize a pointer to whole CSS pixels.
// Give the end dates about four pixels each, while leaving short books and
// the midpoint unchanged. Pointer capture can deliver coordinates outside.
export function timelineIndex(x: number, width: number, total: number) {
  if (width <= 0 || total <= 1) return 0
  const inset = clamp(4 - width / total, 0, width / 4)
  return clamp(Math.floor(((x - inset) / (width - 2 * inset)) * total), 0, total - 1)
}

// The image center is expressed as a fraction of the output rectangle.
// Inverse rotate its corners to find the minimum scale without blank edges.
export function placement(sw: number, sh: number, width: number, height: number, t: Adjustment) {
  const rad = (t.angle * Math.PI) / 180,
    c = Math.cos(rad),
    s = Math.sin(rad)
  const x = t.x * width,
    y = t.y * height
  const w = Math.abs(c) * width + Math.abs(s) * height + 2 * Math.abs(c * x + s * y)
  const h = Math.abs(s) * width + Math.abs(c) * height + 2 * Math.abs(c * y - s * x)
  const scale = Math.max((width / sw) * t.zoom, (height / sh) * t.zoom, w / sw, h / sh)
  return { cx: x + width / 2, cy: y + height / 2, w: sw * scale, h: sh * scale, rad }
}

export const constrain = (a: Adjustment): Adjustment => ({
  x: clamp(a.x, -0.5, 0.5),
  y: clamp(a.y, -0.5, 0.5),
  angle: clamp(a.angle, -45, 45),
  zoom: clamp(a.zoom, 1, 4),
})

export function imagePlacement(ratio: number, sw: number, sh: number, params: Adjustment) {
  const p = placement(sw, sh, ratio, 1, params)
  return {
    width: (p.w / ratio) * 100 + '%',
    height: p.h * 100 + '%',
    left: (p.cx / ratio) * 100 + '%',
    top: p.cy * 100 + '%',
    transform: 'translate(-50%,-50%) rotate(' + params.angle + 'deg)',
  }
}

// Match the old point between two fingertips to their new midpoint. The
// angle and scale are clamped before calculating the new image centre.
export function pinch(
  start: Adjustment,
  source: { width: number; height: number },
  rect: { width: number; height: number; left: number; top: number },
  from: { x: number; y: number },
  to: { x: number; y: number },
  radians: number,
  scale: number,
): Adjustment {
  const p = placement(source.width, source.height, rect.width, rect.height, start)
  const oldZoom = p.w / Math.max(rect.width, (rect.height * source.width) / source.height)
  const angle = clamp(start.angle + (radians * 180) / Math.PI, -45, 45)
  const zoom = clamp(oldZoom * scale, 1, 4)
  const delta = ((angle - start.angle) * Math.PI) / 180
  const c = (Math.cos(delta) * zoom) / oldZoom,
    s = (Math.sin(delta) * zoom) / oldZoom
  const dx = from.x - rect.left - p.cx,
    dy = from.y - rect.top - p.cy
  return constrain({
    x: (to.x - rect.left - c * dx + s * dy) / rect.width - 0.5,
    y: (to.y - rect.top - s * dx - c * dy) / rect.height - 0.5,
    angle,
    zoom,
  })
}
