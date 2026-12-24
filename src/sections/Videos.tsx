import { SectionHead } from '../components/SectionHead'
import { VideoCard } from '../components/VideoCard'
import { videos } from '../lib/videos'

export function Videos() {
  if (videos.length === 0) return null
  return (
    <section id="videos" className="section section-videos">
      <div className="container">
        <SectionHead
          index="02"
          kicker="Videos"
          title={
            <>
              See it <em>in motion.</em>
            </>
          }
          lead="Watch a correction from start to finish, or follow the Windows setup."
        />
        <div className="video-grid">
          {videos.map((video) => (
            <VideoCard key={video.id} video={video} />
          ))}
        </div>
        <p className="videos-note">
          Every clip is rendered from the real interface at 1280×720.
        </p>
      </div>
    </section>
  )
}
