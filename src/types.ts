export interface Session {
  id?: string
  ocr?: string
  tags?: string[]
  errors?: string[]
  status?: string
  title: string
  note: string
  next?: string
  urls: string[]
  time: number
  img?: string
}

export interface Preferences {
  name: string
  view: 'grid' | 'list'
  reduced: boolean
}

export interface Library {
  connected: boolean
  semantic: boolean
  rows: Session[]
  sample: boolean
  review: (row: Session) => void
  edit: (row?: Session) => void
  remove: (row: Session) => void
}
