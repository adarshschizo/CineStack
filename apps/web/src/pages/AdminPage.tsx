import { Link } from 'react-router-dom'
import { MetricStrip } from '../components/MetricStrip'
import { ProgressList } from '../components/ProgressList'
import { SectionHeading } from '../components/SectionHeading'
import { useVlms } from '../context/VlmsContext'
import { useAsyncData } from '../hooks/useAsyncData'
import { api } from '../services/api'
import type { VideoStatus } from '../types/vlms'

export function AdminPage() {
  const { revision, resetDemoData, updateVideoStatus } = useVlms()
  const { data, loading, error } = useAsyncData(() => api.getAdminData(), [revision])

  async function handleStatusChange(videoId: string, status: VideoStatus) {
    await updateVideoStatus(videoId, status)
  }

  return (
    <main className="page-shell">
      <section className="page-hero page-hero--admin">
        <SectionHeading
          eyebrow="Operations dashboard"
          title="Monitor ingestion, moderation, and playback quality in one place."
          text="This admin view is a stronger version of the earlier landing section, now promoted into a full page with queues and summary stats."
        />
      </section>

      <MetricStrip items={data?.stats ?? []} />

      <section className="content-section admin-toolbar">
        <div>
          <p className="eyebrow">Catalog controls</p>
          <h3>Server-backed demo data is active.</h3>
          <p className="section-text">
            Uploads and status updates now go through the API and persist on the backend development store.
          </p>
        </div>
        <button
          type="button"
          className="secondary-action button-reset"
          onClick={() => void resetDemoData()}
        >
          Reset demo catalog
        </button>
      </section>

      <section className="content-section dashboard-section">
        <div className="dashboard-grid">
          <article className="dashboard-card dashboard-card--wide">
            <div className="dashboard-card__header">
              <h3>Library health</h3>
              <span>Updated 5 min ago</span>
            </div>
            <ProgressList items={data?.adminHealth ?? []} />
          </article>

          <article className="dashboard-card stack-card">
            <div className="dashboard-card__header">
              <h3>Moderation queue</h3>
              <span>Needs action</span>
            </div>
            <div className="queue-list">
              {(data?.moderationQueue ?? []).map((item) => (
                <div key={item.title} className="queue-row">
                  <div>
                    <strong>{item.title}</strong>
                    <span>{item.issue}</span>
                  </div>
                  <em>{item.owner}</em>
                </div>
              ))}
            </div>
          </article>

          <article className="dashboard-card stack-card">
            <div className="dashboard-card__header">
              <h3>Search trends</h3>
              <span>Last 7 days</span>
            </div>
            <ul className="tag-list">
              {(data?.searchTrends ?? []).map((tag) => (
                <li key={tag}>{tag}</li>
              ))}
            </ul>
          </article>

          <article className="dashboard-card stack-card">
            <div className="dashboard-card__header">
              <h3>Recent uploads</h3>
              <span>{loading ? 'Loading...' : 'Latest additions'}</span>
            </div>
            <div className="recent-list">
              {(data?.recentUploads ?? []).map((video) => (
                <div key={video.id} className="recent-row">
                  <div>
                    <strong>{video.title}</strong>
                    <span>{video.category} | {video.duration} | {video.visibility}</span>
                  </div>
                  <div className="recent-row__controls">
                    <select
                      aria-label={`Change status for ${video.title}`}
                      value={video.status}
                      onChange={(event) =>
                        void handleStatusChange(video.id, event.target.value as VideoStatus)
                      }
                    >
                      <option value="draft">Draft</option>
                      <option value="review">Review</option>
                      <option value="processing">Processing</option>
                      <option value="ready">Ready</option>
                    </select>
                    <Link className="secondary-action recent-row__action" to={`/player?video=${video.id}`}>
                      Open
                    </Link>
                  </div>
                </div>
              ))}
            </div>
            {error ? <p className="status-copy">{error}</p> : null}
          </article>

          <article className="dashboard-card stack-card">
            <div className="dashboard-card__header">
              <h3>Recent activity</h3>
              <span>Audit trail</span>
            </div>
            <div className="activity-list">
              {(data?.recentActivity ?? []).map((entry) => (
                <div key={entry.id} className={`activity-row activity-row--${entry.tone}`}>
                  <div>
                    <strong>{entry.message}</strong>
                    <span>{entry.detail}</span>
                  </div>
                  <time dateTime={entry.createdAt}>
                    {new Date(entry.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </time>
                </div>
              ))}
            </div>
          </article>
        </div>
      </section>
    </main>
  )
}