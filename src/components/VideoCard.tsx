import { useState } from 'react'

import { formatChapterTime, formatDuration, type VideoEntry } from '../lib/videos'
import { PlayIcon } from './Icons'

export function VideoCard({ video }: { video: VideoEntry }) {
  const [playing, setPlaying] = useState(false)
  const [posterFailed, setPosterFailed] = useState(false)
  const [videoFailed, setVideoFailed] = useState(false)

  const duration = formatDuration(video.duration)
  const chapters = video.chapters.filter((chapter) => chapter.title)

  return (
    <article className="card card-hover flex flex-col overflow-hidden p-3 sm:p-4">
      <div className="video-frame">
        {playing && !videoFailed ? (
          <video
            key={video.id}
            src={video.file}
            poster={posterFailed ? undefined : video.poster}
            controls
            autoPlay
            playsInline
            preload="metadata"
            aria-label={video.title}
            onError={() => setVideoFailed(true)}
          />
        ) : videoFailed ? (
          <div className="video-fallback" role="status">
            <p>
              This video could not be loaded right now.
              <br />
              <button type="button" className="mt-3 underline underline-offset-4" onClick={() => { setVideoFailed(false); setPlaying(false) }}>
                Back to poster
              </button>
            </p>
          </div>
        ) : (
          <>
            {posterFailed ? (
              <div className="video-placeholder" aria-hidden>
                Pencraft
              </div>
            ) : (
              <img
                src={video.poster}
                alt=""
                loading="lazy"
                decoding="async"
                onError={() => setPosterFailed(true)}
              />
            )}
            <button
              type="button"
              className="video-play"
              onClick={() => setPlaying(true)}
              aria-label={`Play video: ${video.title}${duration ? ` (${duration})` : ''}`}
            >
              <span className="video-play-badge" aria-hidden>
                <PlayIcon />
              </span>
            </button>
            {duration ? <span className="video-duration">{duration}</span> : null}
          </>
        )}
      </div>

      <div className="flex flex-1 flex-col px-1.5 pt-4 pb-1 sm:px-2">
        <h3 className="text-[16.5px] leading-snug font-semibold tracking-[-0.02em] text-ink">{video.title}</h3>
        <p className="prose-p mt-1.5 text-[14px]">{video.summary}</p>

        {chapters.length > 0 ? (
          <ul className="mt-4 space-y-1.5 border-t border-line pt-3.5 text-[12.5px] text-muted">
            {chapters.map((chapter, index) => {
              const time = formatChapterTime(chapter.at)
              return (
                <li key={`${chapter.at}-${index}`} className="flex items-baseline gap-2.5">
                  {time ? <span className="w-9 shrink-0 text-right font-semibold tabular-nums text-faint">{time}</span> : null}
                  <span>{chapter.title}</span>
                </li>
              )
            })}
          </ul>
        ) : null}
      </div>
    </article>
  )
}
