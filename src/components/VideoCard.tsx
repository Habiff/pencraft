import { useState } from 'react'

import { track } from '../lib/analytics'
import { formatDuration, type VideoEntry } from '../lib/videos'
import { PlayIcon } from './Icons'

export function VideoCard({ video }: { video: VideoEntry }) {
  const [playing, setPlaying] = useState(false)
  const [posterFailed, setPosterFailed] = useState(false)
  const [videoFailed, setVideoFailed] = useState(false)

  const duration = formatDuration(video.duration)
  const chapters = video.chapters.filter((chapter) => chapter.title)

  return (
    <article className="video-card">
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
              <button
                type="button"
                className="video-retry"
                onClick={() => {
                  setVideoFailed(false)
                  setPlaying(false)
                }}
              >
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
                width={1280}
                height={720}
                loading="lazy"
                decoding="async"
                onError={() => setPosterFailed(true)}
              />
            )}
            <button
              type="button"
              className="video-play"
              onClick={() => { track('video_play', { video_id: video.id, video_title: video.title }); setPlaying(true) }}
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

      <div className="video-copy">
        <h3>{video.title}</h3>
        <p>{video.summary}</p>
        {chapters.length > 0 ? (
          <details className="video-chapters">
            <summary>
              Chapters <span>{chapters.length}</span>
            </summary>
            <ol>
              {chapters.map((chapter, index) => {
                const time = formatDuration(chapter.at)
                return (
                  <li key={`${chapter.at}-${index}`}>
                    {time ? <span>{time}</span> : null}
                    <span>{chapter.title}</span>
                  </li>
                )
              })}
            </ol>
          </details>
        ) : null}
      </div>
    </article>
  )
}
