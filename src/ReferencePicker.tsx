import { useEffect, useMemo, useState } from 'react'
import { Check, ChevronRight, ImagePlus } from 'lucide-react'
import { clockText, dateText, type Collection, type Frame } from './model'
import { Picture, Sheet } from './ui'
import './reference-picker.css'

interface ReferencePickerProps {
  items: Collection[]
  selectedId?: string
  onPick: (collection: Collection, frame: Frame) => void
  onClose: () => void
  onImport: () => void
}

type Choice = { collection: Collection; frame: Frame }
const newestFirst = (a: Choice, b: Choice) =>
  b.frame.at.localeCompare(a.frame.at) || b.frame.created - a.frame.created

function byMonth(items: Collection[]) {
  const photos = items.flatMap((collection) => collection.frames.map((frame) => ({ collection, frame })))
  const months = new Map<string, Choice[]>()
  for (const photo of photos.sort(newestFirst)) {
    // Use the stored local date even when the device's time zone changes.
    const month = photo.frame.at.slice(0, 7)
    const group = months.get(month)
    if (group) group.push(photo)
    else months.set(month, [photo])
  }
  return Array.from(months)
}

export function ReferencePicker({ items, selectedId, onPick, onClose, onImport }: ReferencePickerProps) {
  const [all, setAll] = useState(false)
  const active = useMemo(() => items.filter(({ book, frames }) => !book.archived && frames.length), [items])
  // library() orders frames oldest first, but collections by pin and edit time.
  const recent = useMemo(
    () => active.map((collection) => ({ collection, frame: collection.frames.at(-1)! })).sort(newestFirst),
    [active],
  )
  const months = useMemo(() => (all ? byMonth(active) : []), [all, active])

  useEffect(() => {
    if (all) return
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('dialog[open]'))
        onClose()
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [all, onClose])

  function photo({ collection, frame }: Choice) {
    const selected = selectedId === frame.id
    return (
      <button
        key={frame.id}
        type="button"
        className="reference-choice"
        aria-label={`复拍 ${collection.book.title}，${dateText(frame.at)} ${clockText(frame.at)}`}
        aria-pressed={selected}
        onClick={() => onPick(collection, frame)}
      >
        <Picture frame={frame} look={collection.book.look} hold small />
        {selected && <Check aria-hidden />}
      </button>
    )
  }

  return (
    <>
      <div className="reference-overlay" hidden={all}>
        <button type="button" className="reference-dismiss" aria-label="收起复拍选择" onClick={onClose} />
        <section className="reference-tray" aria-label="最近">
          {recent.length ? (
            <>
              <div className="reference-heading">
                <h2>最近</h2>
                <button type="button" aria-haspopup="dialog" onClick={() => setAll(true)}>
                  全部 <ChevronRight aria-hidden />
                </button>
              </div>
              <div className="reference-strip">
                {recent.map(photo)}
                <button type="button" className="reference-import" aria-label="从相册导入" onClick={onImport}>
                  <ImagePlus aria-hidden />
                  导入
                </button>
              </div>
            </>
          ) : (
            <div className="reference-empty">
              <p>还没有可复拍的照片</p>
              <button type="button" onClick={onImport}>
                <ImagePlus aria-hidden />
                从相册导入
              </button>
            </div>
          )}
        </section>
      </div>
      {all && (
        <Sheet title="全部照片" close={() => setAll(false)} className="reference-sheet">
          <button type="button" aria-label="从相册导入" className="reference-sheet-import" onClick={onImport}>
            <ImagePlus aria-hidden />
          </button>
          <div className="reference-months">
            {months.map(([month, choices]) => (
              <section className="reference-month" key={month}>
                <h3>
                  {month.slice(0, 4)}年{Number(month.slice(5))}月
                </h3>
                <div className="reference-grid">{choices.map(photo)}</div>
              </section>
            ))}
          </div>
        </Sheet>
      )}
    </>
  )
}
