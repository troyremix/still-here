// Afterglow v1. Fixed sRGB response across the whole book, without auto exposure.
const channel = (lo: number, hi: number, mid: number) =>
  Uint8ClampedArray.from({ length: 256 }, (_, i) => {
    const x = i / 255
    return lo + (hi - lo) * x + mid * 4 * x * (1 - x)
  })
const red = channel(13, 255, 8),
  green = channel(12, 249, 2),
  blue = channel(15, 237, -6)
export function warm(data: Uint8ClampedArray) {
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i],
      g = data[i + 1],
      b = data[i + 2],
      l = 0.21 * r + 0.72 * g + 0.07 * b
    data[i] = red[Math.round(r * 0.95 + l * 0.05)]
    data[i + 1] = green[Math.round(g * 0.95 + l * 0.05)]
    data[i + 2] = blue[Math.round(b * 0.95 + l * 0.05)]
  }
}
