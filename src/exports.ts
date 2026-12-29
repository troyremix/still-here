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

export async function diptych(book: Book, frames: [Frame, Frame], caption: string, dates: boolean) {
  const portrait = book.ratio < 1
  const pad = 96,
    gap = 48
  const width = portrait ? 2160 : 1728
  const w = portrait ? (width - pad * 2 - gap) / 2 : width - pad * 2
  const h = Math.round(w / book.ratio)
  const step = h + (dates ? 126 : gap)
  const bottom = 208 + (portrait ? h : step + h)
  const height = bottom + (dates ? 100 : 40) + (caption ? 104 : 0) + 96
  const ctx = surface(width, height)
  try {
    ctx.fillStyle = '#f8f6f0'
    ctx.fillRect(0, 0, width, height)
    ctx.fillStyle = '#283d32'
    ctx.textBaseline = 'middle'
    ctx.font = '60px "Songti SC", "Noto Serif CJK SC", serif'
    ctx.fillText(book.title, pad, 112, width - pad * 2 - (dates ? 540 : 0))
    ctx.font = '34px "PingFang SC",sans-serif'
    if (dates) {
      ctx.textAlign = 'right'
      ctx.fillText(interval(frames[0].at, frames[1].at), width - pad, 119, 510)
    }
    ctx.textAlign = 'left'
    for (const [i, f] of frames.entries()) {
      const pic = await render((await asset(f.id)).original, book.ratio, f.adjust, 2048, book.look)
      const x = pad + (portrait ? i * (w + gap) : 0),
        y = 208 + (!portrait ? i * step : 0)
      ctx.drawImage(pic, x, y, w, h)
      release(pic)
      if (dates) {
        ctx.fillStyle = '#706d60'
        ctx.font = '32px monospace'
        ctx.fillText(dateText(f.at) + '  ' + clockText(f.at), x, y + h + 46)
      }
    }
    if (caption) {
      ctx.fillStyle = '#353932'
      ctx.font = '44px "Songti SC", "Noto Serif CJK SC", serif'
      ctx.fillText(caption, pad, height - 139, width - pad * 2)
    }
    frames.forEach((f, i) => {
      ctx.fillStyle = f.color
      ctx.fillRect(pad + i * 98, height - 78, 90, 16)
    })
    return new File([await jpeg(ctx.canvas, 0.95)], safeTitle(book.title) + '-两个时刻.jpg', {
      type: 'image/jpeg',
    })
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
