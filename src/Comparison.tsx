import { useState, type CSSProperties } from 'react'
import { ArrowLeftRight, ChevronDown, ChevronLeft, ChevronsLeftRight, Share } from 'lucide-react'
import { dateText, clockText, interval } from './model'
import { usePhotos, type Photo, label } from './photos'
import { IconButton, Picture } from './ui'
import { ChoosePhoto, Segments } from './Gallery'
import { ExportSheet } from './Storage'

function Reveal({ pair }: { pair: [Photo, Photo] }) {
  const [split, setSplit] = useState(50)
  const [a, b] = pair
  return (
    <div
      className="reveal"
      style={{ '--position': split + '%', '--ratio': b.group.book.ratio } as CSSProperties}
    >
      <Picture frame={b.frame} look={b.group.book.look} alt={label(b.frame)} />
      <div className="reveal-mask">
        <Picture frame={a.frame} look={a.group.book.look} alt={label(a.frame)} />
      </div>
      <div className="reveal-line">
        <i>
          <ChevronsLeftRight />
        </i>
      </div>
      <input
        type="range"
        aria-label="滑动对比"
        min={0}
        max={100}
        step={0.1}
        value={split}
        onChange={(e) => setSplit(e.target.valueAsNumber)}
        onDoubleClick={() => setSplit(50)}
      />
    </div>
  )
}

export function Comparison({ first, second }: { first: Photo; second: Photo }) {
  const app = usePhotos()
  const [ids, setIds] = useState([first.frame.id, second.frame.id])
  const a = app.byId.get(ids[0]) ?? first
  const b = app.byId.get(ids[1]) ?? second
  const pair: [Photo, Photo] = [a, b]
  const [mode, setMode] = useState<'slider' | 'pair'>(
    a.group.book.ratio === b.group.book.ratio ? 'slider' : 'pair',
  )
  const [which, choose] = useState<0 | 1>()
  const [share, setShare] = useState(false)
  const wide = a.group.book.ratio > 1 || b.group.book.ratio > 1
  return (
    <main className="album comparison" aria-label="照片对比">
      <header className="viewer-top velvet">
        <IconButton label="返回照片" onClick={app.back}>
          <ChevronLeft />
        </IconButton>
        <h1>{interval(a.frame.at, b.frame.at)}</h1>
        <IconButton label="导出对比图" onClick={() => setShare(true)}>
          <Share />
        </IconButton>
      </header>
      <div className="compare-stage">
        {mode === 'slider' ? (
          <Reveal key={ids.join('/')} pair={pair} />
        ) : (
          <div className={'side-by-side' + (wide ? ' wide-pair' : '')}>
            {pair.map((p) => (
              <Picture key={p.frame.id} frame={p.frame} look={p.group.book.look} alt={label(p.frame)} />
            ))}
          </div>
        )}
      </div>
      <footer className="compare-bottom velvet">
        <div className="compare-choices">
          {pair.map((photo, i) => (
            <button
              className="compare-choice"
              key={photo.frame.id}
              onClick={() => choose(i === 0 ? 0 : 1)}
              aria-label={i === 0 ? '更换第一张' : '更换第二张'}
            >
              <Picture frame={photo.frame} look={photo.group.book.look} small />
              <span>
                {dateText(photo.frame.at)}
                <small>{clockText(photo.frame.at)}</small>
              </span>
              <ChevronDown />
            </button>
          ))}
          <IconButton label="交换照片" onClick={() => setIds([b.frame.id, a.frame.id])}>
            <ArrowLeftRight />
          </IconButton>
        </div>
        <Segments
          name="对比方式"
          items={[
            ['slider', '滑动'],
            ['pair', '并排'],
          ]}
          value={mode}
          choose={setMode}
        />
      </footer>
      {which !== undefined && (
        <ChoosePhoto
          title={which === 0 ? '更换第一张' : '更换第二张'}
          source={pair[which === 0 ? 1 : 0]}
          current={pair[which]}
          pick={(p) => {
            setIds(which === 0 ? [p.frame.id, b.frame.id] : [a.frame.id, p.frame.id])
            if (p.group.book.ratio !== pair[which === 0 ? 1 : 0].group.book.ratio) setMode('pair')
            choose(undefined)
          }}
          close={() => choose(undefined)}
        />
      )}
      {share && <ExportSheet photo={a} other={b} close={() => setShare(false)} />}
    </main>
  )
}
