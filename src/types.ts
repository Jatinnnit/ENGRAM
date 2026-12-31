export interface Session {
  id?: string
  ocr?: string
  tags?: string[]
  errors?: string[]
  status?: string
  precomputed?: boolean
  title: string
  note: string
  next?: string
  urls: string[]
  time: number
  img?: string
  thumbnail?: string
  revision?: string
}

export interface Preferences {
  name: string
  view: 'grid' | 'list'
  reduced: boolean
  companion?: import('./services/companions').CompanionId
  companionName?: string
  companionPlacement?: import('./services/companions').CompanionPlacement
  companionTips?: boolean
  companionDesktop?: boolean
}

export interface Frame {
  id: string
  time: number
  ocr: string
  errors: string[]
  bytes: number
  ms: number
}

export interface FocusSession {
  id: string
  title: string
  note: string
  start: number
  end: number|null
  duration: number
  interval: number
  next: string
  urls: string[]
  status: 'active'|'review'|'saved'
  examined: number
  skipped: number
  frames: Frame[]
  demo?: boolean
}

export interface Library {
  connected: boolean
  semantic: boolean
  intelligence: import('./services/intelligence').Intelligence
  rows: Session[]
  sample: boolean
  review: (row: Session) => void
  edit: (row?: Session) => void
  remove: (row: Session) => void
}
