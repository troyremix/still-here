import { useState, useEffect, type ReactNode } from 'react'
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Flower,
  Leaf,
  Snowflake,
  SunMedium,
  LockKeyhole,
  Maximize2,
  Play,
  Pause,
} from 'lucide-react'
import { Header, IconButton, StartActions, Sheet, useApp } from './ui'
import { dayCount, clamp } from './model'

const seasons = [
  { img: 'spring', name: '春', date: '2025.04.06', time: '08:12', color: '#d5b2a6', icon: <Flower /> },
  { img: 'summer', name: '夏', date: '2025.07.18', time: '10:30', color: '#839366', icon: <SunMedium /> },
  { img: 'autumn', name: '秋', date: '2025.11.16', time: '16:42', color: '#bb7947', icon: <Leaf /> },
  { img: 'winter', name: '冬', date: '2026.01.24', time: '07:54', color: '#abbccc', icon: <Snowflake /> },
]
const image = (index: number) => import.meta.env.BASE_URL + 'images/' + seasons[index].img + '.webp'
const pairs = [
  [0, 2],
  [1, 3],
  [0, 3],
  [1, 2],
]
const alt = (i: number) => '同一扇窗的' + seasons[i].name + '天，AI 生成示例'

export function Wipe({
  first,
  second,
  dates,
}: {
  first: ReactNode
  second: ReactNode
  dates?: [string, string]
}) {
  const [position, setPosition] = useState(50)
  function slide(target: HTMLInputElement, x: number) {
    const bounds = target.getBoundingClientRect()
    setPosition(clamp(Math.round(((x - bounds.left) / bounds.width) * 100), 0, 100))
  }
  return (
    <div className="wipe">
      <div>{second}</div>
      <div style={{ clipPath: 'inset(0 ' + (100 - position) + '% 0 0)' }}>{first}</div>
      {dates && (
        <span aria-hidden className="sample-dates">
          <span style={{ opacity: clamp((position - 31) / 6, 0, 1) }}>{dates[0]}</span>
          <span style={{ opacity: clamp((69 - position) / 6, 0, 1) }}>{dates[1]}</span>
        </span>
      )}
      <i className="wipe-divider" style={{ left: position + '%' }}>
        <span>
          <ArrowLeftRight />
        </span>
      </i>
      <input
        type="range"
        aria-label="滑动对比"
        aria-valuetext={'左图 ' + position + '%，右图 ' + (100 - position) + '%'}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return
          e.preventDefault()
          e.currentTarget.setPointerCapture(e.pointerId)
          slide(e.currentTarget, e.clientX)
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) slide(e.currentTarget, e.clientX)
        }}
        min="0"
        max="100"
        value={position}
        onChange={(e) => setPosition(+e.target.value)}
      />
    </div>
  )
}

function Examples({
  initial,
  split,
  pair,
  close,
}: {
  initial: number
  split: boolean
  pair: number[]
  close: () => void
}) {
  const [index, set] = useState(initial)
  const [compare, setCompare] = useState(split)
  const [play, setPlay] = useState(false)
  useEffect(() => {
    if (!play) return
    const timer = setInterval(() => set((i) => (i + 1) % 4), 1450)
    return () => clearInterval(timer)
  }, [play])
  return (
    <Sheet wide title="窗外的四季" close={close} className="examples">
      <div className="example-main">
        {compare ? (
          <Wipe
            first={<img src={image(pair[0])} alt={alt(pair[0])} />}
            second={<img src={image(pair[1])} alt={alt(pair[1])} />}
          />
        ) : (
          <img src={image(index)} alt={alt(index)} />
        )}
      </div>
      <div className="sample-controls">
        <div className="segmented">
          <button aria-pressed={!compare} onClick={() => setCompare(false)}>
            看四季
          </button>
          <button
            aria-pressed={compare}
            onClick={() => {
              setCompare(true)
              setPlay(false)
            }}
          >
            对比
          </button>
        </div>
        {compare ? (
          <span>
            {seasons[pair[0]].name} · {seasons[pair[1]].name}
          </span>
        ) : (
          <button className="text-btn" onClick={() => setPlay(!play)}>
            {play ? <Pause /> : <Play />}
            {play ? '暂停' : '播放'}
          </button>
        )}
      </div>
      {!compare ? (
        <div className="season-timeline">
          {seasons.map((s, i) => (
            <button
              key={s.img}
              aria-pressed={i === index}
              onClick={() => {
                setPlay(false)
                set(i)
              }}
            >
              <i style={{ background: s.color }} />
              {s.name}
            </button>
          ))}
          <input
            aria-label="拖动看四季"
            type="range"
            min={0}
            max={3}
            value={index}
            onChange={(e) => {
              setPlay(false)
              set(+e.target.value)
            }}
          />
        </div>
      ) : (
        <p className="hint center">左右拖动分隔线，看看同一角度的变化。</p>
      )}
      <p className="attribution">AI 生成样片 · 仅作复拍效果演示</p>
    </Sheet>
  )
}

function Season({ index, open }: { index: number; open: () => void }) {
  const s = seasons[index]
  return (
    <button className={'season-label season-' + s.img} onClick={open} aria-label={'查看' + s.name + '日样片'}>
      {s.icon}
      <span>{s.name}</span>
    </button>
  )
}

export function Welcome() {
  const app = useApp()
  const [page, setPage] = useState(0)
  const [show, setShow] = useState<{ index: number; split: boolean }>()
  const [a, b] = pairs[page]
  const days = dayCount(seasons[a].date.replaceAll('.', '-'), seasons[b].date.replaceAll('.', '-'))
  const move = (d: number) => setPage((p) => (p + d + pairs.length) % pairs.length)
  const open = (index: number, split = false) => setShow({ index, split })
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]') || e.target instanceof HTMLInputElement) return
      if (e.key === 'ArrowLeft') move(-1)
      if (e.key === 'ArrowRight') move(1)
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])
  return (
    <div className="welcome page">
      <Header />
      <main className="welcome-main">
        <div className="intro">
          <h1>
            <span>把今天，</span>
            <span>
              拍在昨天的位置<em>。</em>
            </span>
          </h1>
          <p lang="en">Same place. Different days.</p>
          <div className="intro-detail">
            把旧照片叠在取景框里，
            <br />
            回到同一个角度，拍下新的风景。
          </div>
        </div>
        <section className="showcase" aria-label="四季复拍样片" role="region">
          <figure className="cover-print">
            <div className="sample" key={page}>
              <Wipe
                dates={[seasons[a].date, seasons[b].date]}
                first={<img src={image(a)} alt={alt(a)} fetchPriority="high" draggable={false} />}
                second={<img src={image(b)} alt={alt(b)} fetchPriority="high" draggable={false} />}
              />
              <IconButton label="滑动对比两张样片" className="compare-btn" onClick={() => open(a, true)}>
                <Maximize2 />
              </IconButton>
            </div>
            <figcaption className="sample-switch">
              <IconButton label="上一组样片" onClick={() => move(-1)}>
                <ChevronLeft />
              </IconButton>
              <div className="season-pair">
                <Season index={a} open={() => open(a)} />
                <i style={{ backgroundColor: seasons[a].color }} />
                <span aria-live="polite">
                  相隔 <b>{days}</b> 天
                </span>
                <i style={{ backgroundColor: seasons[b].color }} />
                <Season index={b} open={() => open(b)} />
              </div>
              <IconButton label="下一组样片" onClick={() => move(1)}>
                <ChevronRight />
              </IconButton>
            </figcaption>
          </figure>
        </section>
        <div className="welcome-start">
          <StartActions />
          <button className="local-line" onClick={() => app.popup('settings')}>
            <LockKeyhole />
            免登录，照片仅保存在本机
          </button>
        </div>
      </main>
      {show && (
        <Examples initial={show.index} split={show.split} pair={[a, b]} close={() => setShow(undefined)} />
      )}
    </div>
  )
}
