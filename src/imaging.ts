import { type Adjustment, type Draft, type Frame, type Look, getImage, localTime, validTime } from './model'
import { placement } from './geometry'
import { warm } from './tone'

export function surface(w: number, h: number, read = false) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(w))
  canvas.height = Math.max(1, Math.round(h))
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: read })
  if (!ctx) throw new Error('图像处理内存不足，请关闭其他页面后重试。')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingQuality = 'high'
  return ctx
}
export function release(c: HTMLCanvasElement) {
  c.width = 1
  c.height = 1
}
export async function jpeg(c: HTMLCanvasElement, quality = 0.94) {
  return new Promise<Blob>((resolve, reject) =>
    c.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('未能生成照片，请重试。'))),
      'image/jpeg',
      quality,
    ),
  )
}
export function loadImage(file: Blob) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(
        new Error(
          /^image\/hei[cf]$/.test(file.type)
            ? '当前浏览器无法读取这张 HEIC 照片。请在支持的 Safari 中打开，或先将照片转成 JPEG。'
            : '这张照片无法读取，请选择 JPEG、PNG 或当前浏览器支持的照片格式。',
        ),
      )
    }
    img.src = url
  })
}
export async function readDraft(original: Blob, at?: string): Promise<Draft> {
  if (!original.type && original instanceof File) {
    const extension = original.name.split('.').pop()?.toLowerCase()
    if (extension && ['jpg', 'jpeg', 'heic', 'heif', 'png', 'webp', 'avif', 'gif'].includes(extension)) {
      original = new File([original], original.name, {
        type: 'image/' + (extension === 'jpg' ? 'jpeg' : extension),
        lastModified: original.lastModified,
      })
    }
  }
  if (!/^image\/(jpeg|jpg|png|webp|heic|heif|avif|gif)$/i.test(original.type))
    throw new Error('请选择一张 JPEG、PNG 或手机相册里的照片。')
  if (original.size > 100 * 1024 * 1024) throw new Error('照片大于 100 MB，请选择较小的版本。')
  const image = await loadImage(original)
  const { naturalWidth: width, naturalHeight: height } = image
  if (!width || !height || width * height > 120e6) throw new Error('照片尺寸超出支持范围，请缩小后再试。')
  if (!at) {
    let captured: Date | undefined
    try {
      const exifr = await import('exifr')
      const data = await exifr.parse(original, ['DateTimeOriginal', 'CreateDate'])
      captured = data?.DateTimeOriginal || data?.CreateDate
    } catch {
      /* Metadata is optional. */
    }
    if (!(captured instanceof Date) || !Number.isFinite(captured.getTime()))
      captured =
        original instanceof File && original.lastModified > 0 ? new Date(original.lastModified) : new Date()
    at = localTime(captured)
    if (!validTime(at)) at = localTime()
  }
  return { original, width, height, at }
}
export async function grab(video: HTMLVideoElement): Promise<Draft> {
  const { videoWidth: width, videoHeight: height } = video
  if (!width || !height || video.readyState < 2) throw new Error('请等取景画面就绪再拍摄。')
  const ctx = surface(width, height)
  try {
    ctx.drawImage(video, 0, 0, width, height)
    return { original: await jpeg(ctx.canvas, 0.97), width, height, at: localTime(), camera: true }
  } finally {
    release(ctx.canvas)
  }
}

// Deterministic small palette. Downweight deep shadows, highlights and gray.
export function swatch(canvas: HTMLCanvasElement) {
  const ctx = surface(40, 40)
  ctx.drawImage(canvas, 0, 0, 40, 40)
  const data = ctx.getImageData(0, 0, 40, 40).data
  release(ctx.canvas)
  const groups = new Map<number, number[]>()
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i],
      g = data[i + 1],
      b = data[i + 2]
    const l = (r + g + b) / 3,
      chroma = Math.max(r, g, b) - Math.min(r, g, b)
    const weight = (l < 24 || l > 236 ? 0.12 : 1) * (0.22 + Math.min(1, chroma / 65))
    const bin = (r >> 6) * 16 + (g >> 6) * 4 + (b >> 6)
    const v = groups.get(bin) || [0, 0, 0, 0]
    v[0] += weight
    v[1] += weight * r
    v[2] += weight * g
    v[3] += weight * b
    groups.set(bin, v)
  }
  const [weight, ...color] = [...groups.values()].sort((a, b) => b[0] - a[0])[0]
  return (
    '#' +
    color
      .map((v) =>
        Math.round(v / weight)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}

let worker: Worker | null | undefined
let jobId = 0
const jobs = new Map<number, (p?: Uint8ClampedArray) => void>()
function processTone(pixels: Uint8ClampedArray) {
  if (worker === undefined) {
    try {
      worker = new Worker(new URL('./tone.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = ({ data }) => {
        jobs.get(data.id)?.(data.pixels)
        jobs.delete(data.id)
      }
      worker.onerror = () => {
        worker?.terminate()
        worker = null
        jobs.forEach((done) => done())
        jobs.clear()
      }
    } catch {
      worker = null
    }
  }
  return new Promise<void>((resolve) => {
    const finish = (result?: Uint8ClampedArray) => {
      if (result) pixels.set(result)
      else warm(pixels)
      resolve()
    }
    if (!worker) return finish()
    const id = jobId++
    jobs.set(id, finish)
    try {
      worker.postMessage({ id, pixels })
    } catch {
      jobs.delete(id)
      finish()
    }
  })
}
async function addDusk(ctx: CanvasRenderingContext2D) {
  const { width, height } = ctx.canvas
  // Limit transient RAM on iPhone during large exports.
  for (let y = 0; y < height; y += 512) {
    const strip = ctx.getImageData(0, y, width, Math.min(512, height - y))
    await processTone(strip.data)
    ctx.putImageData(strip, 0, y)
  }
}
export async function render(
  file: Blob,
  ratio: number,
  adjust: Adjustment,
  maxEdge: number,
  look: Look = 'original',
) {
  const img = await loadImage(file)
  const sw = img.naturalWidth,
    sh = img.naturalHeight
  const fit = placement(sw, sh, ratio, 1, adjust)
  const unit = Math.min(maxEdge / Math.max(ratio, 1), sw / fit.w)
  const ctx = surface(ratio * unit, unit, look === 'dusk')
  const { width, height } = ctx.canvas
  const p = placement(sw, sh, width, height, adjust)
  ctx.save()
  ctx.translate(p.cx, p.cy)
  ctx.rotate(p.rad)
  ctx.drawImage(img, -p.w / 2, -p.h / 2, p.w, p.h)
  ctx.restore()
  if (look === 'dusk') await addDusk(ctx)
  return ctx.canvas
}

export async function thumbnail(file: Blob, ratio: number, adjust: Adjustment) {
  const c = await render(file, ratio, adjust, 1080)
  try {
    return { color: swatch(c), thumb: await jpeg(c, 0.9) }
  } finally {
    release(c)
  }
}

export async function styled(file: Blob, look: Look, maxSize = 1280) {
  const img = await loadImage(file)
  const scale = Math.min(1, maxSize / Math.max(img.naturalWidth, img.naturalHeight))
  const ctx = surface(img.naturalWidth * scale, img.naturalHeight * scale, true)
  try {
    ctx.drawImage(img, 0, 0, ctx.canvas.width, ctx.canvas.height)
    if (look === 'dusk') await addDusk(ctx)
    return await jpeg(ctx.canvas)
  } finally {
    release(ctx.canvas)
  }
}

export async function asset(id: string) {
  return { original: await getImage(id) }
}

// Only retain a small working set, even when the book has years of photos.
const previews = new Map<string, Promise<Blob>>()
const miniatures = new Map<string, Promise<Blob>>()
export function preview(frame: Frame, look: Look, small = false) {
  const cache = small ? miniatures : previews
  const key = frame.id + ':' + look + ':' + JSON.stringify(frame.adjust)
  let work = cache.get(key)
  if (!work) {
    work = getImage(frame.id, true).then((blob) =>
      !small && look === 'original' ? blob : styled(blob, look, small ? 248 : 1080),
    )
    work.catch(() => cache.delete(key))
  }
  cache.delete(key)
  cache.set(key, work)
  if (cache.size > (small ? 40 : 10)) cache.delete(cache.keys().next().value!)
  return work
}
export function clearPreviews() {
  previews.clear()
  miniatures.clear()
}
