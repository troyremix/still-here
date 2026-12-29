import { useState, useRef, type ReactNode } from 'react'
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Flower,
  Leaf,
  Snowflake,
  SunMedium,
  LockKeyhole,
  Sunrise,
  Sunset,
  Play,
  Pause,
} from 'lucide-react'
import { Header, IconButton, StartActions, Sheet, useApp } from './ui'
import { clamp } from './model'
import { useEffect } from 'react'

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

function Sample({ i, open }: { i: number; open: () => void }) {
  const s = seasons[i]
  return (
    <figure className={'sample sample-' + s.img}>
      <button className="example-img" onClick={open} aria-label={'查看' + s.name + '日样片'}>
        <img key={i} src={image(i)} alt={alt(i)} fetchPriority="high" draggable={false} />
      </button>
      <figcaption>
        <span className="sample-date">
          <i>{s.icon}</i>
          {s.date}
        </span>
        <span className="sample-time">
          {s.time < '12:00' ? <Sunrise /> : <Sunset />}
          {s.time}
        </span>
      </figcaption>
    </figure>
  )
}

export function Wipe({ first, second }: { first: ReactNode; second: ReactNode }) {
  const [position, setPosition] = useState(50)
  return (
    <div className="wipe">
      <div>{second}</div>
      <div style={{ clipPath: 'inset(0 ' + (100 - position) + '% 0 0)' }}>{first}</div>
      <i className="wipe-divider" style={{ left: position + '%' }}>
        <span>
          <ArrowLeftRight />
        </span>
      </i>
      <input
        type="range"
        aria-label="滑动对比"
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

export function Welcome() {
  const app = useApp()
  const [page, setPage] = useState(0)
  const [show, setShow] = useState<{ index: number; split: boolean }>()
  const [a, b] = pairs[page]
  const drag = useRef({ x: 0, y: 0, swiped: false })
  const move = (d: number) => setPage((p) => (p + d + pairs.length) % pairs.length)
  const open = (index: number, split = false) => {
    if (!drag.current.swiped) setShow({ index, split })
  }
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return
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
            把今天，拍在昨天的位置<span>。</span>
          </h1>
          <p>Same place. Different days.</p>
        </div>
        <section className="showcase" aria-label="四季复拍样片" role="region">
          <div
            className="samples"
            onPointerDown={(e) => {
              drag.current = { x: e.clientX, y: e.clientY, swiped: false }
            }}
            onPointerUp={(e) => {
              const dist = e.clientX - drag.current.x
              if (
                Math.abs(dist) > clamp(e.currentTarget.clientWidth * 0.12, 35, 80) &&
                Math.abs(dist) > Math.abs(e.clientY - drag.current.y)
              ) {
                move(dist < 0 ? 1 : -1)
                drag.current.swiped = true
                setTimeout(() => {
                  drag.current.swiped = false
                }, 150)
              }
            }}
          >
            <Sample i={a} open={() => open(a)} />
            <Sample i={b} open={() => open(b)} />
            <IconButton label="滑动对比两张样片" className="compare-btn" onClick={() => open(a, true)}>
              <ArrowLeftRight />
            </IconButton>
          </div>
          <div className="sample-switch">
            <IconButton label="上一组样片" onClick={() => move(-1)}>
              <ChevronLeft />
            </IconButton>
            <div className="dots">
              {pairs.map((_, i) => (
                <button
                  key={i}
                  aria-label={'第 ' + (i + 1) + ' 组样片'}
                  aria-pressed={i === page}
                  onClick={() => setPage(i)}
                >
                  <i />
                </button>
              ))}
            </div>
            <IconButton label="下一组样片" onClick={() => move(1)}>
              <ChevronRight />
            </IconButton>
          </div>
        </section>
        <StartActions />
        <button className="local-line" onClick={() => app.popup('settings')}>
          <LockKeyhole />
          免登录，照片仅保存在本机
        </button>
      </main>
      {show && (
        <Examples initial={show.index} split={show.split} pair={[a, b]} close={() => setShow(undefined)} />
      )}
    </div>
  )
}
