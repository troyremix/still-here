import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  Archive,
  Camera,
  ChevronLeft,
  Copy,
  Ellipsis,
  HardDrive,
  ImagePlus,
  Images,
  Pin,
  Plus,
  SquareStack,
} from 'lucide-react'
import { Picture, IconButton, Sheet } from './ui'
import { dateText } from './model'
import { label, monthHeading, placeName, usePhotos, type Photo, type Tab } from './photos'

export function Segments<T extends string>({
  name,
  items,
  value,
  choose,
}: {
  name: string
  items: [T, string][]
  value: T
  choose: (value: T) => void
}) {
  return (
    <div className="segments" role="group" aria-label={name}>
      {items.map(([key, title]) => (
        <button key={key} aria-pressed={value === key} onClick={() => choose(key)}>
          {title}
        </button>
      ))}
    </div>
  )
}

function Tile({
  photo,
  cover,
  onClick,
  selected = false,
  disabled = false,
}: {
  photo: Photo
  cover?: boolean
  onClick: (p: Photo) => void
  selected?: boolean
  disabled?: boolean
}) {
  const { frame, group } = photo
  const name = placeName(group)
  const first = group.frames[0]
  return (
    <button
      className="photo-tile"
      data-frame={frame.id}
      aria-label={
        cover
          ? '同机位 ' + (name || label(first)) + '，共 ' + group.frames.length + ' 张'
          : '查看 ' + label(frame)
      }
      aria-current={selected || undefined}
      disabled={disabled}
      onClick={() => onClick(photo)}
    >
      <Picture frame={frame} look={group.book.look} hold small />
      {group.frames.length > 1 && (
        <span className="stack-count">
          <Copy />
          {cover ? group.frames.length : null}
        </span>
      )}
      {cover && group.book.pinned && <Pin className="pinned" />}
      {cover && (
        <span className="place-label">
          {name && <strong>{name}</strong>}
          <span>
            {dateText(first.at)}
            {dateText(frame.at) !== dateText(first.at)
              ? ' – ' + dateText(frame.at).slice(first.at.slice(0, 4) === frame.at.slice(0, 4) ? 5 : 0)
              : ''}
          </span>
        </span>
      )}
    </button>
  )
}

export function Gallery({ tab, anchor }: { tab: Tab; anchor?: string }) {
  const app = usePhotos()
  const [options, show] = useState(false)
  const photos = tab === 'places' ? app.places : [...(tab === 'archive' ? app.archived : app.all)].reverse()
  const [month, setMonth] = useState('')
  const scroll = useRef<HTMLDivElement>(null)
  function updateMonth() {
    const node = scroll.current
    if (!node || !photos.length || tab === 'places') return
    const tile = node.querySelector<HTMLButtonElement>('.photo-tile')
    if (!tile) return
    const columns = Math.round((node.clientWidth + 2) / (tile.offsetWidth + 2))
    const row = Math.floor((node.scrollTop + 1) / (tile.offsetHeight + 2))
    const photo = photos[Math.max(0, row) * columns]
    if (photo) setMonth(monthHeading(photo.frame.at))
  }
  useLayoutEffect(() => {
    if (anchor) {
      const index = photos.findIndex(
        (p) =>
          p.frame.id === anchor ||
          (tab === 'places' && p.group.book.id === app.byId.get(anchor)?.group.book.id),
      )
      if (index >= 0)
        scroll.current?.querySelectorAll('.photo-tile')[index]?.scrollIntoView({ block: 'nearest' })
    }
    updateMonth()
  }, [anchor, app.items, tab])
  const archived = tab === 'archive'
  const cover = tab === 'places'
  return (
    <main className="album gallery" aria-label="相册">
      <header className="library-top velvet">
        {archived && (
          <IconButton label="返回相册" onClick={() => app.grid()}>
            <ChevronLeft />
          </IconButton>
        )}
        <h1>{archived ? '已归档' : '相册'}</h1>
        {photos.length > 0 && !cover && <span>{month}</span>}
        <div />
        <IconButton label="相册选项" onClick={() => show(true)}>
          <Ellipsis />
        </IconButton>
        <IconButton label="返回相机" onClick={() => app.camera()}>
          <Camera />
        </IconButton>
      </header>
      {photos.length ? (
        <div className="library-scroll" ref={scroll} onScroll={updateMonth}>
          <div className={'photo-grid' + (cover ? ' places' : '')} data-size={photos.length}>
            {photos.map((photo) => (
              <Tile key={photo.frame.id} photo={photo} cover={cover} onClick={(p) => app.view(p, cover)} />
            ))}
          </div>
        </div>
      ) : (
        <div className="gallery-empty">
          {cover ? <SquareStack /> : archived ? <Archive /> : <Images />}
          <h2>{cover ? '还没有复拍过的照片' : archived ? '没有归档照片' : '还没有照片'}</h2>
          <p>
            {cover
              ? '选一张照片复拍，就能在这里一起看。'
              : archived
                ? '归档的照片只会出现在这里。'
                : '拍一张，或从相册导入已有的照片。'}
          </p>
          {!archived && (
            <button
              className="porcelain"
              onClick={() => (cover && app.all.length ? app.grid() : app.camera())}
            >
              {cover && app.all.length ? '选择照片' : '打开相机'}
            </button>
          )}
        </div>
      )}
      {!archived && (
        <div className="library-dock">
          <Segments<Tab>
            name="相册范围"
            items={[
              ['photos', '全部照片'],
              ['places', '同机位'],
            ]}
            value={tab}
            choose={(t) => app.grid(t)}
          />
          <IconButton label="导入照片" onClick={() => app.add()}>
            <Plus />
          </IconButton>
        </div>
      )}
      {options && (
        <Sheet title="相册选项" close={() => show(false)}>
          {!archived && (
            <button
              className="action"
              onClick={() => {
                show(false)
                app.add()
              }}
            >
              <ImagePlus />
              导入照片
            </button>
          )}
          <button
            className="action"
            onClick={() => {
              show(false)
              app.storage()
            }}
          >
            <HardDrive />
            存储与备份
          </button>
          {!archived && (
            <button className="action" onClick={() => app.grid('archive')}>
              <Archive />
              已归档<span>{app.archived.length}</span>
            </button>
          )}
        </Sheet>
      )}
    </main>
  )
}

export function ChoosePhoto({
  source,
  current,
  pick,
  close,
  title = '选择对比照片',
  children,
}: {
  source: Photo
  current?: Photo
  pick: (photo: Photo) => void
  close: () => void
  title?: string
  children?: ReactNode
}) {
  const app = usePhotos()
  const [place, setPlace] = useState(
    source.group.frames.length > 1 && (!current || current.group === source.group),
  )
  const pool = place
    ? app.sequences.get(source.group.book.id)!
    : source.group.book.archived
      ? app.archived
      : app.all
  const months = new Map<string, Photo[]>()
  for (const photo of [...pool].reverse()) {
    const heading = monthHeading(photo.frame.at)
    let group = months.get(heading)
    if (!group) months.set(heading, (group = []))
    group.push(photo)
  }
  return (
    <Sheet title={title} close={close} className="choose-sheet">
      {source.group.frames.length > 1 && (
        <Segments
          name="选择范围"
          items={[
            ['place', '同机位'],
            ['all', source.group.book.archived ? '已归档' : '全部照片'],
          ]}
          value={place ? 'place' : 'all'}
          choose={(value) => setPlace(value === 'place')}
        />
      )}
      {children}
      <div className="choose-scroll">
        {[...months].map(([month, photos]) => (
          <section key={month}>
            <h3>{month}</h3>
            <div className="photo-grid">
              {photos.map((p) => (
                <Tile
                  key={p.frame.id}
                  photo={p}
                  selected={p === current}
                  disabled={p === source}
                  onClick={pick}
                />
              ))}
            </div>
          </section>
        ))}
      </div>
    </Sheet>
  )
}
