import { useEffect, useState } from 'react'
import { ChevronLeft, Columns2, Copy, Ellipsis, Pause, Play, Share, X } from 'lucide-react'
import { counterpart, dateHeading, placeName, usePhotos, type Photo } from './photos'
import { clockText, interval } from './model'
import { ChoosePhoto, Segments } from './Gallery'
import { Filmstrip, Lightbox } from './Lightbox'
import { PhotoActions, type Tool } from './PhotoActions'
import { IconButton } from './ui'

export function Viewer({ photo, place }: { photo: Photo; place: boolean }) {
  const app = usePhotos()
  const { frame, group } = photo
  const archived = group.book.archived
  const sequence = app.sequences.get(group.book.id)!
  const photos = place ? sequence : archived ? app.archived : app.all
  const index = photos.indexOf(photo)
  const same = sequence.length > 1
  const canCompare = (archived ? app.archived : app.all).length > 1
  const [hidden, hide] = useState(false)
  const [zoom, setZoom] = useState(false)
  const [tool, open] = useState<Tool | 'choose'>()
  const [playing, play] = useState(false)
  const select = (next: Photo, scope = place) => {
    play(false)
    app.view(next, scope, true)
  }
  const grid = () => app.grid(archived ? 'archive' : place && same ? 'places' : 'photos', frame.id)
  const close = () => {
    if (history.state?.depth) app.back()
    else grid()
  }
  const more = (action: Tool | 'choose') => {
    play(false)
    open(action)
  }
  const compare = () => {
    if (same) app.compare(app.byId.get(counterpart(photo).id)!, photo)
    else more('choose')
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return
      if (e.key === 'Escape') {
        if (hidden) hide(false)
        else close()
      }
      if (e.key === 'ArrowLeft' && index > 0) select(photos[index - 1])
      if (e.key === 'ArrowRight' && index < photos.length - 1) select(photos[index + 1])
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  useEffect(() => {
    if (!playing) return
    const pause = () => play(false)
    const timer = setTimeout(() => {
      if (index >= photos.length - 1) pause()
      else app.view(photos[index + 1], true, true)
    }, 1250)
    document.addEventListener('visibilitychange', pause)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', pause)
    }
  }, [playing, index, photos, app])

  return (
    <main className={'album viewer' + (hidden || zoom ? ' immersive' : '')} aria-label="查看照片">
      <header className="viewer-top velvet" inert={hidden || zoom}>
        <button className="library-link" onClick={grid}>
          <ChevronLeft />
          {archived ? '已归档' : '相册'}
        </button>
        <div className="taken">
          <h1>{dateHeading(frame.at)}</h1>
          <time dateTime={frame.at}>{clockText(frame.at)}</time>
        </div>
        <IconButton label="返回相机" onClick={() => app.camera()}>
          <X />
        </IconButton>
      </header>
      <Lightbox
        photos={photos}
        index={index}
        select={select}
        tap={() => {
          play(false)
          hide(!hidden)
        }}
        dismiss={close}
        zoomed={(z) => {
          setZoom(z)
          if (z) play(false)
        }}
        info={() => more('info')}
      />
      <footer className="viewer-bottom velvet" inert={hidden || zoom}>
        {frame.note && (
          <button className="frame-note" onClick={() => more('info')}>
            {frame.note}
          </button>
        )}
        {same && (
          <div className="scope-line">
            <Segments
              name="浏览范围"
              items={[
                ['all', archived ? '已归档' : '全部'],
                ['place', '同机位 ' + sequence.length],
              ]}
              value={place ? 'place' : 'all'}
              choose={(value) => select(photo, value === 'place')}
            />
            {place && (
              <IconButton
                label={playing ? '暂停' : '播放变化'}
                onClick={() => {
                  if (!playing && index === photos.length - 1) app.view(photos[0], true, true)
                  play(!playing)
                }}
              >
                {playing ? <Pause /> : <Play />}
              </IconButton>
            )}
          </div>
        )}
        {photos.length > 1 && <Filmstrip photos={photos} index={index} select={select} />}
        {place && same && (
          <div className="sequence-time">
            {placeName(group) && <span>{placeName(group)}</span>}
            {interval(sequence[0].frame.at, sequence.at(-1)!.frame.at)}
            <span>
              {index + 1} / {photos.length}
            </span>
          </div>
        )}
        <nav className="viewer-actions" aria-label="照片工具">
          <IconButton label="导出照片" onClick={() => more('share')}>
            <Share />
          </IconButton>
          {!archived && (
            <button className="repeat-action" onClick={() => app.camera(photo)}>
              <Copy />
              复拍
            </button>
          )}
          {canCompare && (
            <button className="compare-action" onClick={compare}>
              <Columns2 />
              对比
            </button>
          )}
          {archived && !canCompare && (
            <button className="compare-action" onClick={() => more('archive')}>
              移出归档
            </button>
          )}
          <IconButton label="照片选项" onClick={() => more('menu')}>
            <Ellipsis />
          </IconButton>
        </nav>
      </footer>
      {tool === 'choose' ? (
        <ChoosePhoto
          source={photo}
          close={() => open(undefined)}
          pick={(p) => {
            const order = (p.frame.at.localeCompare(frame.at) || p.frame.created - frame.created) < 0
            app.compare(order ? p : photo, order ? photo : p)
          }}
        />
      ) : (
        tool && (
          <PhotoActions
            photo={photo}
            tool={tool}
            open={(next) => open(next)}
            afterDelete={() => {
              const next = photos[index + 1] ?? photos[index - 1]
              if (next) select(next, place && photos.length > 2)
              else app.grid(archived ? 'archive' : 'photos')
            }}
          />
        )
      )}
    </main>
  )
}
