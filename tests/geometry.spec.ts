import { expect, test } from '@playwright/test'
import { imagePlacement, placement, pinch, timelineIndex } from '../src/geometry'
import { dayCount, validTime, interval } from '../src/model'

test('the editor and export use the same framing and rotated photos cover all corners', () => {
  let maxOverflow = 0
  let maxError = 0
  for (const [sw, sh] of [
    [3024, 4032],
    [4032, 3024],
    [480, 480],
    [2000, 500],
    [500, 2000],
  ])
    for (const ratio of [0.75, 4 / 3])
      for (const angle of [-45, -19.5, -0.3, 0, 1, 20, 45])
        for (const x of [-0.5, -0.08, 0, 0.25, 0.5])
          for (const y of [-0.5, 0, 0.1, 0.5])
            for (const zoom of [1, 1.4, 4]) {
              const w = ratio * 1200,
                h = 1200
              const a = { angle, x, y, zoom }
              const p = placement(sw, sh, w, h, a)
              const css = imagePlacement(ratio, sw, sh, a)
              maxError = Math.max(
                maxError,
                Math.abs((parseFloat(css.width) * w) / 100 - p.w),
                Math.abs((parseFloat(css.height) * h) / 100 - p.h),
                Math.abs((parseFloat(css.left) * w) / 100 - p.cx),
                Math.abs((parseFloat(css.top) * h) / 100 - p.cy),
              )
              for (const xx of [0, w])
                for (const yy of [0, h]) {
                  const dx = xx - p.cx,
                    dy = yy - p.cy
                  const ix = dx * Math.cos(p.rad) + dy * Math.sin(p.rad)
                  const iy = -dx * Math.sin(p.rad) + dy * Math.cos(p.rad)
                  maxOverflow = Math.max(maxOverflow, Math.abs(ix) - p.w / 2, Math.abs(iy) - p.h / 2)
                }
            }
  expect(maxOverflow).toBeLessThan(1e-7)
  expect(maxError).toBeLessThan(1e-7)
})

test('time strips keep the first and last date reachable on a phone, including subpixel days', () => {
  // WebKit reported x = 349 on a 350 px strip when dragging to 99.9%.
  expect(timelineIndex(349, 350, 365)).toBe(364)
  for (const width of [276, 335, 350, 352.5, 390, 640]) {
    for (const total of [1, 2, 4, 10, 100, 365, 2000, 50000]) {
      expect(timelineIndex(-50, width, total)).toBe(0)
      expect(timelineIndex(3, width, total)).toBe(0)
      expect(timelineIndex(width / 2, width, total)).toBe(Math.floor(total / 2))
      expect(timelineIndex(width - 3, width, total)).toBe(total - 1)
      expect(timelineIndex(width + 50, width, total)).toBe(total - 1)
      const indices = Array.from({ length: Math.ceil(width) }, (_, x) => timelineIndex(x, width, total))
      expect(indices.every((value, i) => !i || value >= indices[i - 1])).toBe(true)
      if (total <= 100) expect(new Set(indices).size).toBe(total)
    }
  }
})

test('calendar day counts and wall-clock intervals survive leap days and time changes', () => {
  expect(dayCount('2024-02-28T23:50', '2024-03-01T00:01')).toBe(2)
  expect(interval('2025-11-02T01:40', '2025-11-02T03:20')).toBe('相隔 1 小时 40 分钟')
  expect(interval('2026-01-01T23:59', '2026-01-02T00:01')).toBe('相隔 1 天')
  expect(validTime('2026-02-29T02:00')).toBe(false)
  expect(validTime('2024-02-29T02:00')).toBe(true)
})

test('off-centre two-finger alignment keeps the reference under the fingers', () => {
  const before = { x: 0, y: 0, zoom: 1, angle: 0 }
  const rect = { width: 360, height: 480, left: 15, top: 45 }
  const from = { x: 140, y: 220 },
    to = { x: 153, y: 232 }
  const after = pinch(before, { width: 3024, height: 4032 }, rect, from, to, Math.PI / 18, 1.7)
  const p = placement(3024, 4032, 360, 480, after)
  const x = ((from.x - rect.left - 180) * p.w) / 360
  const y = ((from.y - rect.top - 240) * p.h) / 480
  expect(rect.left + p.cx + x * Math.cos(p.rad) - y * Math.sin(p.rad)).toBeCloseTo(to.x, 5)
  expect(rect.top + p.cy + x * Math.sin(p.rad) + y * Math.cos(p.rad)).toBeCloseTo(to.y, 5)
  expect(after.angle).toBeCloseTo(10, 5)
  expect(after.zoom).toBeCloseTo(1.7, 5)
})
