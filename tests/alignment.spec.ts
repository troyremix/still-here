import { expect, test } from '@playwright/test'
import {
  gradients,
  guideSize,
  inspectAnchor,
  makePatch,
  matchPatch,
  stablePoints,
  suggestFraming,
  outlinePixels,
} from '../src/alignment'
import { placement } from '../src/geometry'
import { neutral } from '../src/model'

function pattern(w: number, h: number, sample: (x: number, y: number) => number) {
  const pixels = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      pixels[i] = pixels[i + 1] = pixels[i + 2] = sample(x, y)
      pixels[i + 3] = 255
    }
  return pixels
}

test('nearby corners survive a shift and exposure change, with two observations required', () => {
  for (const ratio of [3 / 4, 4 / 3]) {
    const { width: w, height: h } = guideSize(ratio)
    const point = { x: 0.45, y: 0.57 }
    const corner = (x: number, y: number) =>
      x >= Math.round(w * point.x) && y >= Math.round(h * point.y) ? 185 : 50
    const ref = gradients(pattern(w, h, corner), w, h)
    const patch = makePatch(ref, point)
    expect(patch).toBeTruthy()
    for (const [dx, dy] of [
      [0, 0],
      [-7, 2],
      [6, -14],
      [-15, 4],
      [9, 9],
    ]) {
      const current = gradients(
        pattern(w, h, (x, y) => corner(x - dx, y - dy) * 0.68 + 22),
        w,
        h,
      )
      const m = matchPatch(ref, current, patch)
      expect(m).toBeTruthy()
      expect(m!.point.x).toBeCloseTo(point.x + dx / w, 2)
      expect(m!.point.y).toBeCloseTo(point.y + dy / h, 2)
      expect(stablePoints([], [m], ratio)).toEqual([null])
      expect(stablePoints([m], [m], ratio)).toEqual([m!.point])
      expect(stablePoints([m], [null], ratio)).toEqual([null])
    }
    const distant = gradients(
      pattern(w, h, (x, y) => corner(x - 36, y)),
      w,
      h,
    )
    expect(matchPatch(ref, distant, patch)).toBeNull()
  }
})

test('uniform surfaces, straight edges, repeating patterns and obscured corners cannot claim a lock', () => {
  const w = 240,
    h = 180,
    p = { x: 0.5, y: 0.5 }
  const flat = pattern(w, h, () => 100)
  const edge = pattern(w, h, (x) => (x >= 120 ? 235 : 20))
  const corner = pattern(w, h, (x, y) => (x >= 120 && y >= 90 ? 225 : 25))
  const tiled = pattern(w, h, (x, y) => (Math.floor(x / 6) % 2 === Math.floor(y / 6) % 2 ? 200 : 20))
  const source = gradients(corner, w, h),
    patternField = gradients(tiled, w, h)
  expect(inspectAnchor(source, p).reason).toBeNull()
  expect(inspectAnchor(source, { x: 0.018, y: 0.5 }).reason).toBe('edge')
  expect(inspectAnchor(patternField, p).reason).toBe('repeat')
  expect(inspectAnchor(gradients(flat, w, h), p).reason).toBe('weak')
  expect(makePatch(gradients(flat, w, h), p)).toBeNull()
  expect(makePatch(gradients(edge, w, h), p)).toBeNull()
  expect(matchPatch(source, gradients(flat, w, h), makePatch(source, p))).toBeNull()
  expect(matchPatch(patternField, patternField, makePatch(patternField, p))).toBeNull()
  expect(outlinePixels(flat, w, h).strokes).toBe(0)
  const ink = outlinePixels(corner, w, h)
  expect(ink.strokes).toBeGreaterThan(150)
  expect(ink.ink[(40 * w + 40) * 4 + 3]).toBe(0)
})

test('post-capture suggestions are conservative and honour crop, scale and rotation', () => {
  const fixed = [
    { x: 0.31, y: 0.39 },
    { x: 0.77, y: 0.64 },
  ]
  for (const ratio of [3 / 4, 4 / 3]) {
    const source = { width: ratio * 1200, height: 1200 }
    const moved = fixed.map((p) => ({ x: p.x + 0.012, y: p.y - 0.013 }))
    expect(suggestFraming(source, ratio, neutral, fixed, fixed).kind).toBe('aligned')
    expect(suggestFraming(source, ratio, neutral, fixed, [fixed[0], null]).kind).toBe('uncertain')
    expect(suggestFraming(source, ratio, neutral, fixed, [fixed[1], fixed[0]]).kind).toBe('uncertain')
    const one = suggestFraming(source, ratio, neutral, [fixed[0]], [moved[0]])
    expect(one.kind).toBe('apply')
    if (one.kind === 'apply') {
      const box = placement(source.width, source.height, ratio, 1, one.value)
      expect(((moved[0].x - 0.5) * box.w) / ratio + box.cx / ratio).toBeCloseTo(fixed[0].x, 6)
      expect((moved[0].y - 0.5) * box.h + box.cy).toBeCloseTo(fixed[0].y, 6)
      expect(box.w).toBeGreaterThan(ratio)
    }
    const v = { ...neutral, zoom: 1.4 }
    const current = placement(source.width, source.height, ratio, 1, v)
    const angle = Math.PI / 60,
      scale = 1.03
    const shifted = fixed.map((p) => {
      const x = (p.x - 0.5) * ratio - 0.021,
        y = p.y - 0.5 + 0.01
      return {
        x: 0.5 + (x * Math.cos(angle) + y * Math.sin(angle)) / (ratio * scale),
        y: 0.5 + (y * Math.cos(angle) - x * Math.sin(angle)) / scale,
      }
    })
    const result = suggestFraming(source, ratio, v, fixed, shifted)
    expect(result.kind).toBe('apply')
    if (result.kind === 'apply') {
      const box = placement(source.width, source.height, ratio, 1, result.value)
      expect(box.w / current.w).toBeCloseTo(scale, 6)
      expect(result.value.x * ratio).toBeCloseTo(0.021, 6)
      expect(result.value.y).toBeCloseTo(-0.01, 6)
      expect(result.value.angle).toBeCloseTo(3, 6)
    }
  }
})

test('a small off-centre shift uses less crop than centring the midpoint and improves both distant corners', () => {
  const fixed = [
    { x: 0.119, y: 0.831 },
    { x: 0.68, y: 0.2 },
  ]
  const ratio = 4 / 3
  const source = { width: 960, height: 720 }
  const found = fixed.map((p) => ({ x: p.x + 0.012, y: p.y + 0.011 }))
  const result = suggestFraming(source, ratio, neutral, fixed, found)
  expect(result.kind).toBe('apply')
  if (result.kind === 'apply') {
    const value = result.value
    expect(value.zoom).toBeGreaterThan(1)
    expect(value.zoom).toBeLessThan(1.02)
    const box = placement(source.width, source.height, ratio, 1, value)
    expect(box.w / 2).toBeGreaterThanOrEqual(Math.max(box.cx, ratio - box.cx) - 1e-8)
    expect(box.h / 2).toBeGreaterThanOrEqual(Math.max(box.cy, 1 - box.cy) - 1e-8)
    for (const [i, p] of found.entries()) {
      const dx = box.cx + (p.x - 0.5) * box.w - ratio * fixed[i].x
      const dy = box.cy + (p.y - 0.5) * box.h - fixed[i].y
      expect(Math.hypot(dx, dy)).toBeLessThan(0.011)
    }
  }
  const far = fixed.map((p) => ({ x: p.x + 0.06, y: p.y + 0.06 }))
  expect(suggestFraming(source, ratio, neutral, fixed, far).kind).toBe('limited')
})
