import { useEffect, useLayoutEffect, useState, useRef, type CSSProperties, type PointerEvent } from 'react'
import {
  ArrowLeftRight,
  BookOpen,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Download,
  Ellipsis,
  Eye,
  FileImage,
  Focus,
  ImagePlus,
  Images,
  NotebookPen,
  Pause,
  Play,
  RotateCcw,
  Settings2,
  Share,
  Trash2,
  X,
} from 'lucide-react'
import {
  type Collection,
  type Frame,
  type Book,
  clockText,
  dateText,
  dayCount,
  interval,
  clamp,
  removePhoto,
  reference,
  failure,
  updateBook,
} from './model'
import {
  Busy,
  ColorStrip,
  ErrorLine,
  IconButton,
  PageTitle,
  PhotoPicker,
  Picture,
  Row,
  Sheet,
  useApp,
  useObjectURL,
} from './ui'
import { clearPreviews, preview } from './imaging'
import { timelineIndex } from './geometry'
import { single, diptych } from './exports'
import { FileActions, LocalNotice } from './Panels'
import { Wipe } from './Welcome'

export function Album({
  collection,
  selected,
  makePair = false,
  notice = false,
}: {
  collection: Collection
  selected?: string
  makePair?: boolean
  notice?: boolean
}) {
  const app = useApp()
  const { frames, book } = collection
  const [active, setActive] = useState(selected)
  const total = frames.length
  const match = frames.findIndex((f) => f.id === active)
  const index = match < 0 ? total - 1 : match
  const current = frames[index]
  // Keep decoding bounded even for books with hundreds of frames.
  const withStrip = total > 1 && total <= 10 && book.ratio >= 1
  const [playing, play] = useState(false)
  const [press, hold] = useState(false)
  const [compare, swap] = useState(false)
  const [showRaw, raw] = useState(false)
  const [showNotice, show] = useState(notice)
  const [panel, setPanel] = useState<
    'pair' | 'menu' | 'single' | 'wipe' | 'delete' | 'base' | 'zoom' | 'thumbs' | undefined
  >(makePair ? 'pair' : undefined)
  const [error, setError] = useState('')
  const pointerX = useRef(0)
  const moved = useRef(false)
  const [holdTimer] = useState<{ id?: number }>(() => ({}))
  const first = frames[0],
    last = frames[total - 1]
  const showingFirst = compare || press
  const frame = showingFirst ? first : current
  const look = showRaw ? 'original' : book.look
  const left = first
  const right = current.id === first.id ? last : current
  const go = (n: number) => {
    swap(false)
    hold(false)
    play(false)
    setActive(frames[clamp(n, 0, total - 1)].id)
  }
  const seek = (e: PointerEvent<HTMLInputElement>) => {
    const { left, width } = e.currentTarget.getBoundingClientRect()
    go(timelineIndex(e.clientX - left, width, total))
  }
  const lock = useRef(false)
  const removing = useRef(false)
  useEffect(() => {
    if (!playing || total < 2) return
    const timer = setTimeout(() => {
      if (index === total - 1) {
        play(false)
        return
      }
      setActive(frames[index + 1].id)
    }, 950)
    return () => clearTimeout(timer)
  }, [playing, index, frames, total])
  useEffect(() => {
    const stop = () => {
      play(false)
      hold(false)
    }
    document.addEventListener('visibilitychange', stop)
    return () => {
      document.removeEventListener('visibilitychange', stop)
      clearTimeout(holdTimer.id)
    }
  }, [holdTimer])
  useEffect(() => {
    // Don't queue extra color work for every date crossed in a fast swipe.
    const timer = setTimeout(() => {
      for (const f of [frames[index + 1], frames[index - 1], first])
        if (f) void preview(f, look).catch(() => {})
    }, 90)
    return () => clearTimeout(timer)
  }, [frames, index, look, first])
  const open = (p: typeof panel) => {
    setPanel(p)
    play(false)
    hold(false)
    swap(false)
    setError('')
  }
  const close = () => open(undefined)
  async function remove() {
    if (removing.current) return
    removing.current = true
    try {
      await removePhoto(book.id, current.id)
      clearPreviews()
      setActive((frames[index - 1] || frames[index + 1])?.id)
      close()
    } catch (e) {
      setError(failure(e))
    } finally {
      removing.current = false
    }
  }
  return (
    <main className="page album-page">
      <PageTitle
        title={book.title}
        backLabel="回到书架"
        back={() => app.shelf(book.archived)}
        option={
          <IconButton
            label="管理摄影书"
            onClick={() => {
              play(false)
              app.manage(book)
            }}
          >
            <Settings2 />
          </IconButton>
        }
      />
      <div className="album-body" style={{ '--ratio': book.ratio } as CSSProperties}>
        <div className="frame-wrap">
          <div className="frame-top">
            <button className="text-btn" onClick={() => open('thumbs')}>
              <Images />
              {showingFirst ? 1 : index + 1} / {total}
            </button>
            <span>
              {dateText(frame.at)}　{clockText(frame.at)}
            </span>
            <IconButton label="照片选项" onClick={() => open('menu')}>
              <Ellipsis />
            </IconButton>
          </div>
          <button
            className="album-image"
            aria-label="打开大图，按住看第一天"
            style={{ aspectRatio: book.ratio }}
            onPointerDown={(e) => {
              if (!e.isPrimary || e.button !== 0) return
              moved.current = false
              pointerX.current = e.clientX
              e.currentTarget.setPointerCapture(e.pointerId)
              lock.current = false
              if (total > 1)
                holdTimer.id = window.setTimeout(() => {
                  hold(true)
                  play(false)
                  lock.current = true
                }, 240)
            }}
            onPointerMove={(e) => {
              if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
              if (Math.abs(e.clientX - pointerX.current) > 12) {
                clearTimeout(holdTimer.id)
                moved.current = true
              }
            }}
            onPointerUp={(e) => {
              if (!e.isPrimary) return
              clearTimeout(holdTimer.id)
              hold(false)
              if (Math.abs(e.clientX - pointerX.current) > 40 && !lock.current) {
                lock.current = true
                go(index + (e.clientX > pointerX.current ? -1 : 1))
              } else if (moved.current) lock.current = true
            }}
            onPointerCancel={() => {
              clearTimeout(holdTimer.id)
              hold(false)
              lock.current = false
            }}
            onLostPointerCapture={() => {
              clearTimeout(holdTimer.id)
              hold(false)
            }}
            onContextMenu={(e) => e.preventDefault()}
            onClick={(e) => {
              if (!lock.current || !e.detail) open('zoom')
              lock.current = false
            }}
          >
            <Picture frame={frame} look={look} alt={book.title + ' · ' + dateText(frame.at)} />
            {showingFirst && <span className="first-label">第一天</span>}
          </button>
          <div className="image-note">
            <p>{frame.note || ' '}</p>
            <IconButton
              label="编辑照片和笔记"
              onClick={() => {
                play(false)
                app.edit(book, current)
              }}
            >
              <NotebookPen />
            </IconButton>
          </div>
        </div>
        <aside className="time-controls">
          <div className="timeline-label">
            <span>
              第 <b>{dayCount(first.at, frame.at) + 1}</b> 天
            </span>
            {book.look !== 'dusk' && total > 1 && (
              <span className="scrub-tip">
                <ArrowLeftRight />
                滑动看变化
              </span>
            )}
            {book.look === 'dusk' && (
              <button aria-pressed={showRaw} className="text-btn" onClick={() => raw(!showRaw)}>
                <Eye />
                {showRaw ? '返回晚照' : '看原色'}
              </button>
            )}
          </div>
          <div className={'time-scroller' + (withStrip ? ' has-strip' : '')}>
            {withStrip && (
              <div className="contact-strip" aria-hidden>
                {frames.map((f) => (
                  <Picture
                    className={frame.id === f.id ? 'active' : ''}
                    key={f.id}
                    frame={f}
                    look={look}
                    small
                    hold
                    style={{ backgroundColor: f.color }}
                  />
                ))}
              </div>
            )}
            <ColorStrip frames={frames} />
            <span
              className="marker"
              style={{ left: ((showingFirst ? 0.5 : index + 0.5) / total) * 100 + '%' }}
            />
            <input
              type="range"
              value={showingFirst ? 0 : index}
              min={0}
              max={total - 1}
              disabled={total === 1}
              aria-label="时间色带"
              aria-valuetext={dateText(frame.at)}
              onChange={(e) => go(Number(e.target.value))}
              onPointerDown={(e) => {
                e.preventDefault()
                e.currentTarget.setPointerCapture(e.pointerId)
                seek(e)
              }}
              onPointerMove={(e) => {
                if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
                seek(e)
              }}
            />
          </div>
          <div className="time-dates">
            <span>{dateText(first.at)}</span>
            <span>{total > 1 ? dateText(last.at) : '第一张'}</span>
          </div>
          {total > 1 ? (
            <div className="playback">
              <IconButton label="前一张" disabled={index === 0} onClick={() => go(index - 1)}>
                <ChevronLeft />
              </IconButton>
              <button
                className="text-btn"
                aria-pressed={showingFirst}
                onClick={() => {
                  play(false)
                  swap(!compare)
                }}
              >
                <RotateCcw />
                {compare ? '回到当天' : '看第一天'}
              </button>
              <button
                className="text-btn"
                onClick={() => {
                  if (index === total - 1 && !playing) setActive(first.id)
                  swap(false)
                  play(!playing)
                }}
              >
                {playing ? <Pause /> : <Play />}
                {playing ? '暂停' : '播放'}
              </button>
              <IconButton label="后一张" disabled={index === total - 1} onClick={() => go(index + 1)}>
                <ChevronRight />
              </IconButton>
            </div>
          ) : (
            <p className="first-hint">下次回到这里，沿着旧照片的轮廓再拍一次。</p>
          )}
          <div className="album-buttons">
            {!book.archived && (
              <button className="btn primary" onClick={() => app.shoot(book, undefined, current.id)}>
                <Camera />
                再拍一张
              </button>
            )}
            {total > 1 ? (
              <button className="btn secondary" onClick={() => open('pair')}>
                <Columns2 />
                制作对照页
              </button>
            ) : (
              <button className="btn secondary" onClick={() => open('single')}>
                <Share />
                导出照片
              </button>
            )}
          </div>
          <div className="album-extras">
            {!book.archived && (
              <button className="text-btn" onClick={() => app.importPhoto(book)}>
                <ImagePlus />
                导入照片
              </button>
            )}
            {total > 1 ? (
              <button className="text-btn" onClick={() => open('wipe')}>
                <ArrowLeftRight />
                滑动对比
              </button>
            ) : (
              <button className="text-btn" onClick={() => app.manage(book)}>
                <Focus />
                机位与设置
              </button>
            )}
            {total > 1 && (
              <IconButton label="导出当前照片" onClick={() => open('single')}>
                <Download />
              </IconButton>
            )}
          </div>
          {showNotice && <LocalNotice close={() => show(false)} />}
        </aside>
      </div>
      {panel === 'thumbs' && (
        <Sheet title={'全部照片 · ' + total} close={close} wide>
          <div className="thumb-grid">
            {frames.map((f, i) => (
              <button
                key={f.id}
                className="pick"
                aria-pressed={f.id === current.id}
                onClick={() => {
                  go(i)
                  close()
                }}
              >
                <Picture frame={f} look={look} hold small />
                <span>{dateText(f.at)}</span>
              </button>
            ))}
          </div>
        </Sheet>
      )}
      {panel === 'zoom' && (
        <Sheet title={dateText(current.at)} wide close={close} className="zoom-panel">
          <div
            className="zoom-img"
            style={{ aspectRatio: book.ratio, '--ratio': book.ratio } as CSSProperties}
          >
            <Picture frame={current} look={look} />
          </div>
          <div className="zoom-bar">
            <IconButton label="前一张" onClick={() => go(index - 1)} disabled={!index}>
              <ChevronLeft />
            </IconButton>
            <p>{current.note || clockText(current.at)}</p>
            <IconButton label="后一张" disabled={index === total - 1} onClick={() => go(index + 1)}>
              <ChevronRight />
            </IconButton>
          </div>
        </Sheet>
      )}
      {panel === 'menu' && (
        <Sheet title="照片选项" close={close}>
          <div className="rows">
            <Row
              icon={<NotebookPen />}
              label="编辑照片和笔记"
              onClick={() => {
                close()
                app.edit(book, current)
              }}
            />
            <Row icon={<Download />} label="导出照片或原片" onClick={() => open('single')} />
            {total > 1 && <Row icon={<Columns2 />} label="制作对照页" onClick={() => open('pair')} />}
            {current.id !== book.baseId && (
              <Row icon={<Focus />} label="设为复拍基准" onClick={() => open('base')} />
            )}
            <Row
              icon={<BookOpen />}
              label="管理摄影书"
              onClick={() => {
                close()
                app.manage(book)
              }}
            />
            {total > 1 && (
              <Row icon={<Trash2 />} danger label="删除这张照片" onClick={() => open('delete')} />
            )}
          </div>
        </Sheet>
      )}
      {panel === 'base' && (
        <Sheet title="更换基准照片？" close={close}>
          <p className="description">
            今后复拍会参照当前照片，原有参考点将被清除。书中的照片和排列顺序不会改变。
          </p>
          <button
            className="btn primary full"
            onClick={async () => {
              try {
                await updateBook(book.id, { baseId: current.id, anchors: [], mode: 'full', outline: false })
                close()
                app.toast('已更换基准照片')
              } catch (e) {
                setError(failure(e))
              }
            }}
          >
            确认更换
          </button>
          <ErrorLine error={error} />
        </Sheet>
      )}
      {panel === 'delete' && (
        <Sheet title="删除这张照片？" close={close}>
          <p className="description">
            这张照片和笔记将从本机永久删除。
            {reference(collection).id === current.id
              ? '删除基准照片后，将改用剩余照片中最早的一张，原有参考点会清除。'
              : ''}
          </p>
          <div className="actions">
            <button onClick={close} className="btn secondary">
              取消
            </button>
            <button className="btn destructive" onClick={remove}>
              确认删除
            </button>
          </div>
          <ErrorLine error={error} />
        </Sheet>
      )}
      {panel === 'single' && <Single book={book} frame={current} close={close} />}
      {panel === 'pair' && frames.length > 1 && (
        <Pair collection={collection} close={close} initial={[left.id, right.id]} />
      )}
      {panel === 'wipe' && (
        <Sheet wide title="滑动对比" close={close}>
          <div
            className="wipe-box"
            style={{ aspectRatio: book.ratio, '--ratio': book.ratio } as CSSProperties}
          >
            <Wipe
              first={<Picture frame={left} look={look} />}
              second={<Picture frame={right} look={look} />}
            />
          </div>
          <div className="wipe-dates">
            <span>{dateText(left.at)}</span>
            <span>{interval(left.at, right.at)}</span>
            <span>{dateText(right.at)}</span>
          </div>
        </Sheet>
      )}
    </main>
  )
}

function Single({ book, frame, close }: { book: Book; frame: Frame; close: () => void }) {
  const [original, set] = useState(false)
  const [file, setFile] = useState<File>()
  const [error, setError] = useState('')
  const url = useObjectURL(file)
  useLayoutEffect(() => {
    let active = true
    setFile(undefined)
    setError('')
    single(book, frame, original)
      .then((f) => {
        if (active) setFile(f)
      })
      .catch((e) => {
        if (active) setError(failure(e))
      })
    return () => {
      active = false
    }
  }, [original, book, frame])
  return (
    <Sheet title="导出照片" close={close}>
      <div className="export-preview">
        {file && url ? <img src={url} alt="导出照片预览" /> : error ? <ErrorLine error={error} /> : <Busy />}
      </div>
      <div className="field-row">
        <span>
          <FileImage />
          版本
        </span>
        <div className="segmented">
          <button aria-pressed={!original} onClick={() => set(false)}>
            成片
          </button>
          <button aria-pressed={original} onClick={() => set(true)}>
            原片
          </button>
        </div>
      </div>
      <p className="hint">
        {original
          ? '未裁切或调色的原始文件，可能包含位置等拍摄信息。'
          : '导出当前构图与整本影调，不含残影和文字。'}
      </p>
      {file ? (
        <FileActions file={file} />
      ) : (
        <button className="btn primary full" disabled>
          准备图片…
        </button>
      )}
    </Sheet>
  )
}

function Pair({
  collection,
  close,
  initial,
}: {
  collection: Collection
  close: () => void
  initial: [string, string]
}) {
  const { frames, book } = collection
  const [ids, set] = useState(initial)
  const [which, choose] = useState<0 | 1>()
  const [caption, write] = useState('')
  const [dates, showDates] = useState(true)
  const [file, setFile] = useState<File>()
  const [error, setError] = useState('')
  const url = useObjectURL(file)
  const a = frames.find((f) => f.id === ids[0]) || frames[0]
  const b = frames.find((f) => f.id === ids[1]) || frames.at(-1)!
  useLayoutEffect(() => {
    let alive = true
    setError('')
    setFile(undefined)
    const timer = setTimeout(() => {
      diptych(book, [a, b], caption.trim(), dates)
        .then((f) => {
          if (alive) setFile(f)
        })
        .catch((e) => {
          if (alive) setError(failure(e))
        })
    }, 175)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [book, a, b, caption, dates])
  return (
    <Sheet title="两个时刻" close={close} className="pair-sheet">
      <div className="export-preview">
        {url && file ? (
          <img src={url} alt="今昔对照页" />
        ) : error ? (
          <ErrorLine error={error} />
        ) : (
          <Busy label="正在排版…" />
        )}
      </div>
      <div className="pair-choose">
        {[a, b].map((f, i) => (
          <button
            key={i}
            aria-label={dateText(f.at) + ' ' + clockText(f.at) + '，选择第' + (i + 1) + '张'}
            onClick={() => choose(i === which ? undefined : (i as 0 | 1))}
            aria-pressed={i === which}
          >
            {dateText(f.at)} <span>{clockText(f.at)}</span>
          </button>
        ))}
        <IconButton label="交换照片" onClick={() => set([ids[1], ids[0]])}>
          <ArrowLeftRight />
        </IconButton>
      </div>
      {which !== undefined && (
        <PhotoPicker
          collection={collection}
          value={ids[which]}
          exclude={ids[1 - which]}
          select={(id) => {
            set(which === 0 ? [id, ids[1]] : [ids[0], id])
            choose(undefined)
          }}
        />
      )}
      <label className="field">
        <input
          aria-label="对照页题字"
          placeholder="给这两个时刻写一句话（可选）"
          value={caption}
          maxLength={36}
          onChange={(e) => write(e.target.value)}
        />
      </label>
      <div className="field-row pair-toggle">
        <button className="text-btn" aria-pressed={dates} onClick={() => showDates(!dates)}>
          <i>{dates ? <Check /> : <X />}</i>显示日期与间隔
        </button>
        <span>无水印 · JPEG</span>
      </div>
      {file ? (
        <FileActions file={file} />
      ) : (
        <button className="btn primary full" disabled>
          导出对照页
        </button>
      )}
    </Sheet>
  )
}
