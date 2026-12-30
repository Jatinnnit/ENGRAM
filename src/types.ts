export interface Session {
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
  rows: Session[]
  sample: boolean
  review: (row: Session) => void
  edit: (row?: Session) => void
  remove: (row: Session) => void
}
