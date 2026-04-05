import { Link, useSearchParams } from 'react-router-dom'
import { SectionHeading } from '../components/SectionHeading'
import { useVlms } from '../context/VlmsContext'
import { useAsyncData } from '../hooks/useAsyncData'
import { api, resolveMediaUrl } from '../services/api'

export function PlayerPage() {
  const [searchParams] = useSearchParams()
  const { revision, selectedVideoId, setSelectedVideoId } = useVlms()
  const requestedId = searchParams.get('video') ?? selectedVideoId
  const { data, loading, error } = useAsyncData(
    () => api.getPlayerData(requestedId ?? undefined),
    [requestedId, revision],
  )

  const selectedVideo = data?.selectedVideo
  const relatedVideos = data?.relatedVideos ?? []

  return (
    <main className="page-shell">
      <section className="page-hero page-hero--player">
        <SectionHeading
          eyebrow="Player preview"
          title="Prototype the streaming experience with metadata around it."
          text="This page loads its metadata and related content from the API, leaving only the actual media stream to be wired next."
        />
      </section>

      <section className="content-section split-layout split-layout--player">
        <article className="player-stage">
          {selectedVideo?.asset?.streamPath ? (
            <div className="player-stage__screen player-stage__screen--media">
              <span className="player-stage__badge">Local stream preview</span>
              <video
                className="player-stage__video"
                controls
                preload="metadata"
                src={resolveMediaUrl(selectedVideo.asset.streamPath)}
              >
                Your browser does not support HTML5 video playback.
              </video>
            </div>
          ) : (
            <div className="player-stage__screen">
              <span className="player-stage__badge">Metadata-only preview</span>
              <strong>{selectedVideo?.title ?? 'Loading selected video'}</strong>
              <p>
                {selectedVideo
                  ? `${selectedVideo.category} playback surface is still placeholder content for catalog seed data.`
                  : 'Preparing player metadata'}
              </p>
            </div>
          )}
          <div className="player-stage__meta">
            <div>
              <span className="eyebrow">Now playing</span>
              <h3>{selectedVideo?.title ?? 'Loading...'}</h3>
            </div>
            <p className="section-text">
              {selectedVideo
                ? `${selectedVideo.category} | ${selectedVideo.duration} | ${selectedVideo.language} | ${selectedVideo.visibility}`
                : 'Loading video metadata...'}
            </p>
            {selectedVideo ? <p className="section-text">{selectedVideo.description}</p> : null}
            {selectedVideo?.asset ? (
              <p className="status-copy">
                Source file: {selectedVideo.asset.originalName} · {(selectedVideo.asset.sizeBytes / (1024 * 1024)).toFixed(1)} MB
              </p>
            ) : (
              <p className="status-copy">This catalog item does not have an uploaded media file yet.</p>
            )}
            {loading ? <p className="status-copy">Loading player data...</p> : null}
            {error ? <p className="status-copy">{error}</p> : null}
          </div>
        </article>

        <div className="sidebar-stack">
          <article className="dashboard-card stack-card">
            <div className="dashboard-card__header">
              <h3>Chapters</h3>
              <span>Timeline</span>
            </div>
            <div className="chapter-list">
              {(selectedVideo?.chapters ?? []).map((chapter) => (
                <div key={chapter.time} className="chapter-row">
                  <strong>{chapter.time}</strong>
                  <span>{chapter.title}</span>
                </div>
              ))}
            </div>
          </article>

          <article className="dashboard-card stack-card">
            <div className="dashboard-card__header">
              <h3>Related videos</h3>
              <span>Suggested</span>
            </div>
            <div className="related-list">
              {relatedVideos.map((video) => (
                <Link
                  key={video.id}
                  className="related-row related-row--link"
                  to={`/player?video=${video.id}`}
                  onClick={() => setSelectedVideoId(video.id)}
                >
                  <div className="related-row__thumb" />
                  <div>
                    <strong>{video.title}</strong>
                    <span>{video.category} | {video.duration}</span>
                  </div>
                </Link>
              ))}
            </div>
          </article>
        </div>
      </section>
    </main>
  )
}