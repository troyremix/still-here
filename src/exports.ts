import type { Photo } from './photos'
import { type Book, type Frame, dateText, clockText, interval, safeTitle, fileExt } from './model'
import { release, surface, asset, jpeg, render } from './imaging'

export async function single(book: Book, f: Frame, original: boolean) {
  const file = (await asset(f.id)).original
  const name = safeTitle(book.title) + '-' + dateText(f.at) + '-' + clockText(f.at).replace(':', '')
  if (original) return new File([file], name + '-原片.' + fileExt(file), { type: file.type })
  const c = await render(file, book.ratio, f.adjust, 3840, book.look)
  try {
    return new File([await jpeg(c)], name + '.jpg', { type: 'image/jpeg' })
  } finally {
    release(c)
  }
}

// Fit each picture in full, even when comparing a landscape import with a portrait.
export async function diptych(pair: [Photo, Photo], caption: string, dates: boolean) {
  const [a, b] = pair
  const side = pair.every((p) => p.group.book.ratio < 1)
  const pad = 54,
    gap = 12
  const w = side ? 1080 : 1620
  const h = side ? 1440 : 1215
  const taller = dates ? 84 : 0
  const width = 2 * pad + (side ? 2 * w + gap : w)
  const height = 2 * pad + (side ? h + taller : 2 * (h + taller) + gap) + (caption ? 110 : 0)
  const ctx = surface(width, height)
  try {
    ctx.fillStyle = '#100b0d'
    ctx.fillRect(0, 0, width, height)
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#fff5ed'
    for (const [i, { frame, group }] of pair.entries()) {
      const pic = await render(
        (await asset(frame.id)).original,
        group.book.ratio,
        frame.adjust,
        2048,
        group.book.look,
      )
      const x = pad + (side ? i * (w + gap) : 0),
        y = pad + (side ? 0 : i * (h + taller + gap))
      const scale = Math.min(w / pic.width, h / pic.height)
      const iw = pic.width * scale,
        ih = pic.height * scale
      ctx.drawImage(pic, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih)
      release(pic)
      if (dates) {
        ctx.font = '36px -apple-system, sans-serif'
        ctx.fillText(dateText(frame.at) + '   ' + clockText(frame.at), x, y + h + 50, w)
      }
    }
    if (dates) {
      ctx.textAlign = 'right'
      ctx.fillStyle = '#dbb5ac'
      ctx.font = '32px sans-serif'
      ctx.fillText(
        interval(a.frame.at, b.frame.at),
        width - pad,
        height - pad - (caption ? 110 : 0) - 34,
        450,
      )
    }
    if (caption) {
      ctx.textAlign = 'center'
      ctx.fillStyle = '#fff5ed'
      ctx.font = '48px "PingFang SC", sans-serif'
      ctx.fillText(caption, width / 2, height - pad - 36, width - 2 * pad)
    }
    return new File(
      [await jpeg(ctx.canvas, 0.95)],
      '照旧-' + dateText(a.frame.at) + '-' + dateText(b.frame.at) + '.jpg',
      { type: 'image/jpeg' },
    )
  } finally {
    release(ctx.canvas)
  }
}

export function download(file: File) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = file.name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}

export function shareSupported(file: File) {
  try {
    return !!navigator.share && !!navigator.canShare?.({ files: [file] })
  } catch {
    return false
  }
}
