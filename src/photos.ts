import { createContext, useContext } from 'react'
import { clockText, dateText, type Collection, type Frame } from './model'

export type Photo = { group: Collection; frame: Frame }
export type Tab = 'photos' | 'places' | 'archive'
export const label = (frame: Frame) => dateText(frame.at) + ' ' + clockText(frame.at)
export const dateHeading = (at: string) =>
  at.slice(0, 4) + '年' + Number(at.slice(5, 7)) + '月' + Number(at.slice(8, 10)) + '日'
export const monthHeading = (at: string) => at.slice(0, 4) + '年' + Number(at.slice(5, 7)) + '月'
export function placeName(group: Collection) {
  const { title } = group.book
  return /^\d{4}\.\d\d\.\d\d · \d\d:\d\d( · 恢复)?$/.test(title) ? '' : title
}

export function catalog(items: Collection[]) {
  const byId = new Map<string, Photo>()
  const all: Photo[] = [],
    archived: Photo[] = [],
    places: Photo[] = []
  const sequences = new Map<string, Photo[]>()
  for (const group of items) {
    const sequence = group.frames.map((frame) => ({ frame, group }))
    sequences.set(group.book.id, sequence)
    for (const photo of sequence) {
      byId.set(photo.frame.id, photo)
      if (group.book.archived) archived.push(photo)
      else all.push(photo)
    }
    if (!group.book.archived && sequence.length > 1) places.push(sequence.at(-1)!)
  }
  const chronological = (a: Photo, b: Photo) =>
    a.frame.at.localeCompare(b.frame.at) || a.frame.created - b.frame.created
  all.sort(chronological)
  archived.sort(chronological)
  places.sort((a, b) => Number(b.group.book.pinned) - Number(a.group.book.pinned) || chronological(b, a))
  return { items, all, archived, places, byId, sequences }
}

export type PhotosActions = ReturnType<typeof catalog> & {
  camera: (photo?: Photo) => void
  grid: (tab?: Tab, anchor?: string) => void
  view: (photo: Photo, place?: boolean, replace?: boolean) => void
  compare: (a: Photo, b: Photo) => void
  back: () => void
  storage: (group?: Collection) => void
  add: (group?: Collection) => void
  toast: (text: string) => void
}
export const PhotosContext = createContext<PhotosActions>(null!)
export const usePhotos = () => useContext(PhotosContext)
export function counterpart(photo: Photo) {
  const {
    frame,
    group: { frames },
  } = photo
  return (
    frames.find((f) => f.id === frame.referenceId && f.id !== frame.id) ??
    (frames[0].id === frame.id ? frames.at(-1)! : frames[0])
  )
}
