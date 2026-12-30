import { thumbnail } from './imaging'
import {
  clockText,
  dateText,
  newBook,
  neutral,
  saveFrame,
  uid,
  type Book,
  type Draft,
  type Frame,
} from './model'

// The viewfinder and thumbnail use the same centred cover crop. Keep the full
// video frame or imported file alongside it so original export remains lossless.
export async function storeShot(draft: Draft, ratio: number, target?: Book, referenceId?: string) {
  const book = target ?? { ...newBook(dateText(draft.at) + ' · ' + clockText(draft.at)), ratio }
  const { thumb, color } = await thumbnail(draft.original, book.ratio, neutral)
  const frame: Frame = {
    id: uid(),
    bookId: book.id,
    referenceId,
    at: draft.at,
    created: Date.now(),
    note: '',
    adjust: neutral,
    color,
    width: draft.width,
    height: draft.height,
    facing: draft.facing,
  }
  await saveFrame(
    book,
    frame,
    { id: frame.id, original: draft.original, thumb },
    target ? 'append' : 'create',
  )
  return frame
}
