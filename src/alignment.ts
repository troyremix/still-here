import { placement } from './geometry'
import type { Adjustment, Point } from './model'

// All matches are in the same centre-cropped space as the viewfinder. A
// bounded search is intentional. Far away or ambiguous objects give no cue.
export const guideSize = (ratio: number) =>
  ratio < 1 ? { width: 180, height: 240 } : { width: 240, height: 180 }

type Field = { width: number; height: number; dx: Float32Array; dy: Float32Array }
export function gradients(pixels: Uint8ClampedArray, width: number, height: number): Field {
  const n = width * height
  const y = new Float32Array(n),
    dx = new Float32Array(n),
    dy = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    y[i] = pixels[4 * i] * 0.299 + pixels[4 * i + 1] * 0.587 + pixels[4 * i + 2] * 0.114
  }
  for (let row = 1; row < height - 1; row++) {
    for (let x = 1, i = row * width + 1; x < width - 1; x++, i++) {
      const a = y[i - width - 1],
        b = y[i - width + 1],
        c = y[i + width - 1],
        d = y[i + width + 1]
      const gx = (b + d - a - c + 2 * (y[i + 1] - y[i - 1])) / 4
      const gy = (c + d - a - b + 2 * (y[i + width] - y[i - width])) / 4
      const gain = Math.min(1, 64 / (Math.sqrt(gx * gx + gy * gy) || 1))
      dx[i] = gx * gain
      dy[i] = gy * gain
    }
  }
  return { width, height, dx, dy }
}

// Thin and suppress small gradients. Draw a transparent, warm tracing over
// the video. This buffer is never drawn into the saved photo.
export function outlinePixels(pixels: Uint8ClampedArray, width: number, height: number) {
  const { dx, dy } = gradients(pixels, width, height)
  const mag = new Float32Array(width * height)
  let energy = 0
  for (let i = 0; i < mag.length; i++) {
    mag[i] = Math.sqrt(dx[i] * dx[i] + dy[i] * dy[i])
    energy += mag[i] * mag[i]
  }
  const threshold = Math.max(10, Math.sqrt(energy / mag.length) * 1.16)
  const ink = new Uint8ClampedArray(pixels.length)
  let strokes = 0
  for (let i = width + 1; i < mag.length - width - 1; i++) {
    const m = mag[i]
    if (m < threshold) continue
    const step =
      Math.abs(dx[i]) > Math.abs(dy[i]) * 2
        ? 1
        : Math.abs(dy[i]) > Math.abs(dx[i]) * 2
          ? width
          : width + (dy[i] * dx[i] > 0 ? 1 : -1)
    if (m < mag[i - step] || m <= mag[i + step]) continue
    ink[i * 4] = 255
    ink[i * 4 + 1] = 211
    ink[i * 4 + 2] = 134
    ink[i * 4 + 3] = Math.min(255, 136 + (m - threshold) * 5)
    strokes++
  }
  return { ink, strokes }
}

const radius = 11,
  reach = 18
export interface Patch {
  x: number
  y: number
  offsets: Int32Array
  norm: number
  anchor: Point
}
function region({ width, height }: Field, anchor: Point) {
  const x = Math.round(anchor.x * (width - 1)),
    y = Math.round(anchor.y * (height - 1))
  if (x <= radius + 1 || y <= radius + 1 || x >= width - radius - 2 || y >= height - radius - 2) return null
  return { x, y }
}
export function makePatch(source: Field, anchor: Point): Patch | null {
  const { width, dx, dy } = source
  const local = region(source, anchor)
  if (!local) return null
  const { x, y } = local
  const offsets: number[] = []
  let xx = 0,
    yy = 0,
    xy = 0
  for (let v = -radius; v <= radius; v += 2) {
    for (let u = -radius; u <= radius; u += 2) {
      const i = (y + v) * width + x + u
      offsets.push(i)
      xx += dx[i] * dx[i]
      yy += dy[i] * dy[i]
      xy += dx[i] * dy[i]
    }
  }
  // A single straight edge cannot determine the displacement along the
  // edge. Require texture along both axes (structure tensor eigenvalues).
  const energy = xx + yy
  if (energy < offsets.length * 85 || xx * yy - xy * xy < 0.042 * energy * energy) return null
  return { x, y, offsets: Int32Array.from(offsets), norm: Math.sqrt(energy), anchor }
}

export type Match = { point: Point; score: number }
export function matchPatch(source: Field, live: Field, patch: Patch | null): Match | null {
  if (!patch || source.width !== live.width || source.height !== live.height) return null
  const { x, y, offsets, anchor, norm } = patch
  const { width, height } = live
  const left = Math.max(-reach, radius + 1 - x),
    right = Math.min(reach, width - radius - 2 - x)
  const top = Math.max(-reach, radius + 1 - y),
    bottom = Math.min(reach, height - radius - 2 - y)
  const pitch = right - left + 1
  const scores = new Float32Array(pitch * (bottom - top + 1))
  let best = 0,
    bx = 0,
    by = 0
  const rx = source.dx,
    ry = source.dy,
    lx = live.dx,
    ly = live.dy
  for (let v = top; v <= bottom; v++) {
    for (let u = left; u <= right; u++) {
      let dot = 0,
        energy = 0
      const offset = v * width + u
      for (let k = 0; k < offsets.length; k++) {
        const i = offsets[k],
          j = i + offset
        const a = lx[j],
          b = ly[j]
        dot += rx[i] * a + ry[i] * b
        energy += a * a + b * b
      }
      if (energy < offsets.length * 48) continue
      const score = dot / (Math.sqrt(energy) * norm)
      scores[(v - top) * pitch + u - left] = score
      if (score > best) {
        best = score
        bx = u
        by = v
      }
    }
  }
  if (best < 0.71 || bx === left || bx === right || by === top || by === bottom) return null
  for (let i = 0; i < scores.length; i++) {
    if (scores[i] <= best - 0.095) continue
    const dx = (i % pitch) + left - bx,
      dy = Math.floor(i / pitch) + top - by
    if (dx * dx + dy * dy > 16) return null
  }
  const index = (by - top) * pitch + bx - left
  const refine = (step: number) => {
    const a = scores[index - step],
      b = scores[index + step]
    const gap = 2 * best - a - b
    return gap > 1e-5 ? Math.max(-0.5, Math.min(0.5, ((b - a) * 0.5) / gap)) : 0
  }
  return {
    point: { x: anchor.x + (bx + refine(1)) / width, y: anchor.y + (by + refine(pitch)) / height },
    score: best,
  }
}

// If a point is ambiguous even in its own reference, tracking it in a
// different season is unreliable. Keep the manual reticle available.
export function inspectAnchor(source: Field, anchor: Point) {
  const patch = makePatch(source, anchor)
  if (!patch) return { patch: null, reason: region(source, anchor) ? 'weak' : 'edge' } as const
  if (!matchPatch(source, source, patch)) return { patch: null, reason: 'repeat' } as const
  return { patch, reason: null } as const
}

export function distance(a: Point, b: Point, ratio: number) {
  return Math.hypot((a.x - b.x) * ratio, a.y - b.y)
}

// The live dots stay hidden until two consecutive samples agree. Never
// predict in a missing frame, even when the last frame was a good match.
export function stablePoints(previous: (Match | null)[], matches: (Match | null)[], ratio: number) {
  return matches.map((m, i) => {
    const before = previous[i]
    if (!m || !before || distance(m.point, before.point, ratio) > 0.019) return null
    return { x: (m.point.x + before.point.x) / 2, y: (m.point.y + before.point.y) / 2 }
  })
}

export type Suggestion = { kind: 'aligned' | 'uncertain' | 'limited' } | { kind: 'apply'; value: Adjustment }
export function suggestFraming(
  source: { width: number; height: number },
  ratio: number,
  current: Adjustment,
  fixed: Point[],
  found: (Point | null)[],
): Suggestion {
  const uncertain = { kind: 'uncertain' } as const
  if (!fixed.length || fixed.length > 2 || fixed.length !== found.length || found.some((p) => !p))
    return uncertain
  const from = found as Point[]
  const error = Math.max(...from.map((p, i) => distance(p, fixed[i], ratio)))
  if (error < 0.0045) return { kind: 'aligned' }
  const p = placement(source.width, source.height, ratio, 1, current)
  const natural = Math.max(ratio / source.width, 1 / source.height)
  const zoom0 = p.w / (source.width * natural)
  const midpoint = ([a, b = a]: Point[]) => ({ x: ((a.x + b.x) * ratio) / 2, y: (a.y + b.y) / 2 })
  const a = midpoint(from),
    b = midpoint(fixed)
  let angle = 0,
    factor = 1
  if (from.length === 2) {
    const u = (from[1].x - from[0].x) * ratio,
      v = from[1].y - from[0].y
    const s = (fixed[1].x - fixed[0].x) * ratio,
      t = fixed[1].y - fixed[0].y
    if (Math.min(Math.hypot(s, t), Math.hypot(u, v)) < 0.15) return uncertain
    angle = Math.atan2(u * t - v * s, u * s + v * t)
    factor = Math.hypot(s, t) / Math.hypot(u, v)
    if (Math.abs(angle) > 0.14 || factor < 0.88 || factor > 1.15) return uncertain
  }
  const theta = p.rad + angle,
    degrees = (theta * 180) / Math.PI
  if (Math.abs(degrees) > 45) return uncertain

  // Work in the rotated image's coordinate system. For any zoom, the
  // centres that leave no empty corners form an axis-aligned rectangle.
  const c = Math.cos(theta),
    s = Math.sin(theta)
  const projectedWidth = Math.abs(c) * ratio + Math.abs(s)
  const projectedHeight = Math.abs(s) * ratio + Math.abs(c)
  const ax = a.x - p.cx,
    ay = a.y - p.cy
  const vx = ax * Math.cos(p.rad) + ay * Math.sin(p.rad)
  const vy = ay * Math.cos(p.rad) - ax * Math.sin(p.rad)
  const tx = (b.x - ratio / 2) * c + (b.y - 0.5) * s
  const ty = (b.y - 0.5) * c - (b.x - ratio / 2) * s
  const minimum = Math.max(factor, 1 / zoom0, projectedWidth / p.w, projectedHeight / p.h)

  // The first scale that can place the matched midpoint exactly. Further
  // magnification would only increase the distance between the two points.
  const fit = (target: number, offset: number, extent: number, span: number) =>
    Math.max((extent + 2 * target) / (span + 2 * offset), (extent - 2 * target) / (span - 2 * offset))
  const exact = Math.max(minimum, fit(tx, vx, projectedWidth, p.w), fit(ty, vy, projectedHeight, p.h))
  const upper = Math.min(exact, 1.22, 4 / zoom0)
  const snap = (v: number, margin: number) => Math.max(-margin, Math.min(margin, v))
  const rotX = Math.cos(angle),
    rotY = Math.sin(angle)
  let best: Adjustment | undefined
  let bestError = Math.min(0.018, error * 0.62)
  // A smaller crop and a slightly offset midpoint can leave both points
  // closer to the reference. Compare the worst point, not just the centre.
  const steps = from.length === 1 || exact === minimum ? 0 : 32
  for (let i = 0; i <= steps; i++) {
    const f = steps ? minimum + (upper - minimum) * (i / steps) : exact
    if (f > upper + 1e-10 || f < minimum - 1e-10 || !Number.isFinite(f)) continue
    const u = snap(tx - f * vx, Math.max(0, (p.w * f - projectedWidth) / 2))
    const v = snap(ty - f * vy, Math.max(0, (p.h * f - projectedHeight) / 2))
    const value = {
      x: (u * c - v * s) / ratio,
      y: u * s + v * c,
      zoom: Math.min(4, Math.max(1, f * zoom0)),
      angle: degrees,
    }
    if (Math.abs(value.x) > 0.5 || Math.abs(value.y) > 0.5) continue
    const visible = placement(source.width, source.height, ratio, 1, value)
    const scale = visible.w / p.w
    const residual = Math.max(
      ...from.map((point, j) => {
        const x = point.x * ratio - p.cx,
          y = point.y - p.cy
        return Math.hypot(
          visible.cx + scale * (x * rotX - y * rotY) - fixed[j].x * ratio,
          visible.cy + scale * (x * rotY + y * rotX) - fixed[j].y,
        )
      }),
    )
    if (residual < bestError) {
      bestError = residual
      best = value
    }
  }
  return best ? { kind: 'apply', value: best } : { kind: 'limited' }
}
