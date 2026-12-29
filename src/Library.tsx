import { useState } from 'react'
import {
  Archive,
  ArchiveRestore,
  ArrowUpRight,
  BookOpen,
  Camera,
  Ellipsis,
  FileArchive,
  HardDriveDownload,
  Plus,
  Pin,
  PinOff,
  Settings2,
  Trash2,
  LocateFixed,
} from 'lucide-react'
import {
  type Collection,
  type Look,
  backupDue,
  dayCount,
  dateText,
  updateBook,
  removeBook,
  failure,
  reference,
} from './model'
import {
  useApp,
  Picture,
  Header,
  IconButton,
  StartActions,
  ColorStrip,
  Row,
  Tone,
  Sheet,
  MarkPoints,
  ErrorLine,
  Footnote,
} from './ui'
import { clearPreviews } from './imaging'
import { rememberCamera } from './cameraStream'

function ShelfItem({ collection, featured = false }: { collection: Collection; featured?: boolean }) {
  const { book, frames } = collection
  const newest = frames.at(-1)!
  const app = useApp()
  return (
    <article className={'shelf-item ' + (featured ? 'featured' : '')}>
      <button className="book-cover" onClick={() => app.album(book)} aria-label={'翻开' + book.title}>
        <Picture frame={newest} look={book.look} hold={!featured} />
        {featured && frames.length > 1 && (
          <div className="cover-inset" aria-hidden>
            <Picture frame={frames[0]} look={book.look} small />
            <span>第一天</span>
          </div>
        )}
        {book.pinned && (
          <span className="pin">
            <Pin />
          </span>
        )}
      </button>
      <div className="book-summary">
        <div className="book-heading">
          <button onClick={() => app.album(book)}>
            <h2>{book.title}</h2>
          </button>
          <IconButton label={'管理' + book.title} onClick={() => app.manage(book)}>
            <Ellipsis />
          </IconButton>
        </div>
        <p className="serif-date">
          {dateText(frames[0].at)}
          {frames.length > 1 ? ' — ' + dateText(newest.at) : ''}
        </p>
        <ColorStrip frames={frames} />
        <div className="book-count">
          <span>{frames.length} 张照片</span>
          <span>第 {dayCount(frames[0].at, newest.at) + 1} 天</span>
        </div>
        <div className="book-tools">
          <button className="text-btn" onClick={() => app.album(book)}>
            翻开摄影书 <ArrowUpRight />
          </button>
          {!book.archived ? (
            <button className="btn primary compact" onClick={() => app.shoot(book)}>
              <Camera />
              再拍一张
            </button>
          ) : (
            <button
              className="text-btn"
              onClick={async () => {
                try {
                  await updateBook(book.id, { archived: false })
                  app.shelf()
                } catch (e) {
                  app.toast(failure(e))
                }
              }}
            >
              <ArchiveRestore />
              移回书架
            </button>
          )}
        </div>
        {backupDue(book) && (
          <button className="backup-nudge" onClick={() => app.backup(book)}>
            <HardDriveDownload />
            有新的记录，导出一份备份
          </button>
        )}
      </div>
    </article>
  )
}
export function Library({ items, archived }: { items: Collection[]; archived: boolean }) {
  const app = useApp()
  const visible = items.filter((item) => item.book.archived === archived)
  return (
    <div className="page">
      <Header shelf />
      <main className="library inner">
        <div className="shelf-top">
          <div>
            <span className="eyebrow">{archived ? 'ARCHIVE' : 'MY COLLECTION'}</span>
            <h1>{archived ? '已归档' : '我的摄影书'}</h1>
          </div>
          <div>
            <button className="text-btn" onClick={() => app.shelf(!archived)}>
              {archived ? <BookOpen /> : <Archive />}
              {archived ? '书架' : '已归档'}
            </button>
            {!archived && !!visible.length && (
              <button className="btn primary compact" onClick={() => app.popup('start')}>
                <Plus />
                新建
              </button>
            )}
          </div>
        </div>
        {visible.length ? (
          <div className="shelf">
            {visible.map((item, i) => (
              <ShelfItem key={item.book.id} collection={item} featured={i === 0} />
            ))}
          </div>
        ) : (
          <div className="empty">
            {archived ? (
              <>
                <Archive />
                <h2>还没有归档的摄影书</h2>
                <button className="text-btn" onClick={() => app.shelf()}>
                  回到书架
                </button>
              </>
            ) : (
              <>
                <BookOpen />
                <h2>第一张，留给哪里？</h2>
                <p>用一张照片记住角度，下次按着它的残影再拍一次。</p>
                <StartActions />
              </>
            )}
          </div>
        )}
        <footer className="library-footer">
          <button className="text-btn" onClick={() => app.popup('restore')}>
            <FileArchive />
            从备份恢复
          </button>
          <Footnote />
        </footer>
      </main>
    </div>
  )
}

export function Manage({ collection, close }: { collection: Collection; close: () => void }) {
  const app = useApp()
  const { book, frames } = collection
  const [title, setTitle] = useState(book.title)
  const [look, setLook] = useState<Look>(book.look)
  const [memo, setMemo] = useState(book.memo)
  const [points, setPoints] = useState(book.anchors)
  const [step, setStep] = useState<'menu' | 'tripod' | 'options' | 'remove'>('menu')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function apply(run: () => Promise<unknown>, msg: string, after?: () => void) {
    setBusy(true)
    setError('')
    try {
      await run()
      close()
      app.toast(msg)
      after?.()
    } catch (e) {
      setBusy(false)
      setError(failure(e))
    }
  }
  const exit = () => {
    if (step === 'menu') close()
    else {
      setError('')
      setStep('menu')
    }
  }
  return (
    <Sheet
      title={
        { menu: book.title, tripod: '机位与参考点', options: '编辑摄影书', remove: '删除摄影书？' }[step]
      }
      close={exit}
      locked={busy}
    >
      {step === 'menu' && (
        <>
          <div className="rows">
            <Row
              icon={<Settings2 />}
              label="书名与影调"
              detail={book.look === 'original' ? '原色' : '晚照'}
              onClick={() => setStep('options')}
            />
            <Row
              icon={<LocateFixed />}
              label="机位与参考点"
              detail={book.memo || '标记不会移动的位置，让下次取景更轻松'}
              onClick={() => setStep('tripod')}
            />
            <Row
              icon={<FileArchive />}
              label="备份这本摄影书"
              detail={
                book.exportedAt
                  ? '上次导出于 ' + new Date(book.exportedAt).toLocaleDateString('zh-CN')
                  : '含原片、日期、笔记和调整记录'
              }
              onClick={() => app.backup(book)}
            />
            <Row
              icon={book.pinned ? <PinOff /> : <Pin />}
              label={book.pinned ? '取消置顶' : '置顶'}
              disabled={busy}
              onClick={() =>
                apply(
                  () => updateBook(book.id, { pinned: !book.pinned }),
                  book.pinned ? '已取消置顶' : '已置顶',
                )
              }
            />
            <Row
              icon={book.archived ? <ArchiveRestore /> : <Archive />}
              label={book.archived ? '移回书架' : '归档'}
              disabled={busy}
              onClick={() =>
                apply(
                  () => updateBook(book.id, { archived: !book.archived }),
                  book.archived ? '已移回书架' : '已归档',
                  () => app.shelf(),
                )
              }
            />
            <Row icon={<Trash2 />} label="删除摄影书" danger onClick={() => setStep('remove')} />
          </div>
        </>
      )}
      {step === 'options' && (
        <>
          <label className="field">
            摄影书名称
            <input
              autoComplete="off"
              maxLength={32}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <div className="tone-preview" style={{ aspectRatio: book.ratio }}>
            <Picture frame={frames.at(-1)!} look={look} />
          </div>
          <div className="field-row">
            <span>整本影调</span>
            <Tone look={look} onChange={setLook} />
          </div>
          <p className="hint">更改会应用到这本书的回看和作品导出，原片始终保留。</p>
          <button
            disabled={busy || !title.trim()}
            className="btn primary full"
            onClick={() => apply(() => updateBook(book.id, { title: title.trim(), look }), '摄影书已更新')}
          >
            保存更改
          </button>
        </>
      )}
      {step === 'tripod' && (
        <>
          <MarkPoints ratio={book.ratio} points={points} onChange={setPoints}>
            <Picture frame={reference(collection)} />
          </MarkPoints>
          <label className="field">
            机位笔记
            <input
              placeholder="例如，站在第二块地砖上，手机举到胸口"
              maxLength={120}
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
            />
          </label>
          <p className="hint">在基准照片上标记位置。下次使用局部残影时，只在标记附近显示旧照片。</p>
          <button
            disabled={busy}
            className="btn primary full"
            onClick={() =>
              apply(
                () =>
                  updateBook(book.id, {
                    memo: memo.trim(),
                    anchors: points,
                    ...(points === book.anchors
                      ? {}
                      : { mode: points.length ? 'local' : 'full', outline: false }),
                  }),
                '机位已记录',
              )
            }
          >
            保存机位
          </button>
        </>
      )}
      {step === 'remove' && (
        <>
          <p className="description">
            《{book.title}》里的 {frames.length} 张照片和所有笔记会从本机永久删除。请先确认已保存需要的备份。
          </p>
          <div className="actions">
            <button className="btn secondary" disabled={busy} onClick={exit}>
              取消
            </button>
            <button
              className="btn destructive"
              disabled={busy}
              onClick={() =>
                apply(
                  async () => {
                    await removeBook(book.id)
                    rememberCamera(book.id)
                  },
                  '摄影书已删除',
                  () => {
                    clearPreviews()
                    app.shelf(book.archived)
                  },
                )
              }
            >
              确认删除
            </button>
          </div>
        </>
      )}
      <ErrorLine error={error} />
    </Sheet>
  )
}
