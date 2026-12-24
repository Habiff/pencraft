import raw from '../../public/videos/videos.json'

export interface VideoChapter {
  title: string
  at: number
}

export interface VideoEntry {
  id: string
  title: string
  summary: string
  file: string
  poster: string
  duration: number
  chapters: VideoChapter[]
}

interface RawVideo {
  id?: unknown
  title?: unknown
  summary?: unknown
  file?: unknown
  poster?: unknown
  duration?: unknown
  chapters?: unknown
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function asNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function asChapters(value: unknown): VideoChapter[] {
  if (!Array.isArray(value)) return []
  const chapters: VideoChapter[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const record = item as { title?: unknown; at?: unknown }
    const title = asString(record.title).trim()
    if (!title) continue
    chapters.push({ title, at: asNumber(record.at) })
  }
  return chapters
}

/** Files in videos.json use site-root paths like /videos/x.mp4. Prefix the deployment base. */
function withBase(path: string): string {
  if (/^https?:\/\//i.test(path)) return path
  const base = import.meta.env.BASE_URL || '/'
  return `${base.replace(/\/$/, '')}/${path.replace(/^\//, '')}`
}

const rawVideos = (raw as { videos?: unknown }).videos

export const videos: VideoEntry[] = Array.isArray(rawVideos)
  ? (rawVideos as RawVideo[])
      .map((item): VideoEntry => {
        const id = asString(item.id)
        return {
          id,
          title: asString(item.title, 'Pencraft video'),
          summary: asString(item.summary),
          file: withBase(asString(item.file, id ? `/videos/${id}.mp4` : '')),
          poster: withBase(asString(item.poster, id ? `/videos/posters/${id}.jpg` : '')),
          duration: asNumber(item.duration),
          chapters: asChapters(item.chapters),
        }
      })
      .filter((video) => video.id !== '' && video.file !== '')
  : []

/** Format seconds as m:ss; returns an empty string for unknown durations. */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return ''
  const whole = Math.round(seconds)
  const minutes = Math.floor(whole / 60)
  const rest = whole % 60
  return `${minutes}:${rest.toString().padStart(2, '0')}`
}

/** Format a chapter start time; returns an empty string when unset. */
export function formatChapterTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return ''
  return formatDuration(seconds)
}
