import {
  gradients,
  guideSize,
  inspectAnchor,
  matchPatch,
  distance,
  outlinePixels,
  suggestFraming,
} from './alignment'
import { placement } from './geometry'
import { preview, loadImage, release, surface } from './imaging'
import { neutral, type Adjustment, type Frame, type Point } from './model'

export async function drawOutline(frame: Frame, canvas: HTMLCanvasElement) {
  const photo = await loadImage(await preview(frame, 'original'))
  const scale = Math.min(1, 640 / Math.max(photo.naturalWidth, photo.naturalHeight))
  canvas.width = Math.round(photo.naturalWidth * scale)
  canvas.height = Math.round(photo.naturalHeight * scale)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return false
  ctx.drawImage(photo, 0, 0, canvas.width, canvas.height)
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const { ink, strokes } = outlinePixels(image.data, image.width, image.height)
  image.data.set(ink)
  ctx.putImageData(image, 0, 0)
  return strokes > Math.min(image.width, image.height) * 0.15
}

// Keep point placement, live guidance and the saved crop in one space.
function drawSample(
  ctx: CanvasRenderingContext2D,
  image: HTMLVideoElement | HTMLImageElement,
  adjustment: Adjustment,
) {
  const { width, height } = ctx.canvas
  const sw = 'videoWidth' in image ? image.videoWidth : image.naturalWidth
  const sh = 'videoHeight' in image ? image.videoHeight : image.naturalHeight
  if (!sw || !sh) throw Error('图像还没准备好')
  const p = placement(sw, sh, width, height, adjustment)
  ctx.save()
  try {
    ctx.translate(p.cx, p.cy)
    ctx.rotate(p.rad)
    ctx.drawImage(image, -p.w / 2, -p.h / 2, p.w, p.h)
  } finally {
    ctx.restore()
  }
  return gradients(ctx.getImageData(0, 0, width, height).data, width, height)
}

export function anchorAdvice(pic: HTMLImageElement, ratio: number, adjustment: Adjustment, points: Point[]) {
  const { width, height } = guideSize(ratio)
  const ctx = surface(width, height, true)
  try {
    const source = drawSample(ctx, pic, adjustment)
    for (const [index, point] of points.entries()) {
      const { reason } = inspectAnchor(source, point)
      if (reason)
        return (
          '第 ' +
          (index + 1) +
          ' 处' +
          {
            edge: '太靠边，往里移一点',
            weak: '纹理太少，试试转角',
            repeat: '图案重复，换个位置',
          }[reason]
        )
    }
    if (points.length === 2 && distance(points[0], points[1], ratio) < 0.15) return '两点太近，试着分开一些'
    return ''
  } finally {
    release(ctx.canvas)
  }
}

export async function makeGuide(frame: Frame, ratio: number, points: Point[]) {
  const photo = await loadImage(await preview(frame, 'original'))
  const { width, height } = guideSize(ratio)
  const ctx = surface(width, height, true)
  try {
    const reference = drawSample(ctx, photo, neutral)
    const patches = points.map((point) => inspectAnchor(reference, point).patch)
    return {
      useful: patches.some(Boolean),
      partial: patches.some((p) => !p),
      dispose: () => release(ctx.canvas),
      locate: (image: HTMLVideoElement | HTMLImageElement, adjustment: Adjustment = neutral) => {
        const live = drawSample(ctx, image, adjustment)
        return patches.map((patch) => matchPatch(reference, live, patch))
      },
    }
  } catch (err) {
    release(ctx.canvas)
    throw err
  }
}

export async function alignPhoto(
  frame: Frame,
  ratio: number,
  points: Point[],
  image: HTMLImageElement,
  current: Adjustment,
) {
  const guide = await makeGuide(frame, ratio, points)
  try {
    const found = guide.locate(image, current).map((m) => m?.point ?? null)
    return suggestFraming(
      { width: image.naturalWidth, height: image.naturalHeight },
      ratio,
      current,
      points,
      found,
    )
  } finally {
    guide.dispose()
  }
}
