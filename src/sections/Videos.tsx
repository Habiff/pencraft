import { Container } from '../components/Container'
import { SectionHeading } from '../components/SectionHeading'
import { VideoCard } from '../components/VideoCard'
import { videos } from '../lib/videos'

export function Videos() {
  return (
    <section id="videos" className="border-y border-line bg-surface py-20 sm:py-28">
      <Container>
        <SectionHeading
          kicker="Videos"
          title={
            <>
              See it <span className="serif-accent text-accent">in motion.</span>
            </>
          }
          lead="Short demos of the real flow: writing with live underlines, installing, choosing AI, everyday use cases and removing Pencraft cleanly."
        />

        {videos.length > 0 ? (
          <div className="mt-12 grid gap-6 md:grid-cols-2">
            {videos.map((video) => (
              <VideoCard key={video.id} video={video} />
            ))}
          </div>
        ) : (
          <p className="prose-p mt-12">Videos are on their way. Check back soon.</p>
        )}
      </Container>
    </section>
  )
}
