import { useDeferredValue, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { MetricStrip } from '../components/MetricStrip'
import { ProgressList } from '../components/ProgressList'
import { SectionHeading } from '../components/SectionHeading'
import { VideoCard } from '../components/VideoCard'
import { useVlms } from '../context/VlmsContext'
import {
  featureCards,
  roleItems,
  workflow,
} from '../data/mockData'
import { useAsyncData } from '../hooks/useAsyncData'
import { api } from '../services/api'
import type { CatalogSort, VideoStatus } from '../types/vlms'

export function HomePage() {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('All')
  const [status, setStatus] = useState<VideoStatus | 'All'>('All')
  const [sortBy, setSortBy] = useState<CatalogSort>('featured')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(6)
  const deferredQuery = useDeferredValue(query)
  const { revision, setSelectedVideoId } = useVlms()
  const { data, loading, error } = useAsyncData(
    () => api.getHomeData({ query: deferredQuery, category, status, sortBy, page, pageSize }),
    [deferredQuery, category, status, sortBy, page, pageSize, revision],
  )

  useEffect(() => {
    setPage(1)
  }, [deferredQuery, category, status, sortBy, pageSize])

  const metrics = data?.metrics ?? []
  const searchTags = data?.searchTags ?? []
  const adminHealth = data?.adminHealth ?? []
  const library = data?.library ?? []
  const categories = data?.categories ?? ['All']
  const statusOptions = data?.statusOptions ?? ['All']
  const pageInfo = data?.pageInfo ?? { page: 1, pageSize, totalItems: 0, totalPages: 1 }

  return (
    <main className="page-shell">
      <section className="hero-section">
        <div className="hero-grid">
          <div className="hero-copy">
            <p className="eyebrow">Media operations for growing libraries</p>
            <h1>Operate the VLMS through a connected web application.</h1>
            <p className="hero-text">
              The interface is now connected to a real API, so catalog search, upload
              flows, and admin actions can move through an actual application boundary.
            </p>
            <div className="hero-actions">
              <Link className="primary-action" to="/admin">
                Explore admin UI
              </Link>
              <Link className="secondary-action" to="/player">
                Open player preview
              </Link>
            </div>
          </div>

          <aside className="hero-panel" aria-label="Platform summary">
            <div className="hero-panel__header">
              <span>Today</span>
              <span>Ops view</span>
            </div>
            <div className="signal-card signal-card--large">
              <p>Publishing queue</p>
              <strong>18 videos pending review</strong>
              <span>{data?.queueSummary ?? 'Loading workflow summary...'}</span>
            </div>
            <div className="mini-metrics">
              {metrics.map((metric) => (
                <article key={metric.label} className="signal-card">
                  <strong>{metric.value}</strong>
                  <span>{metric.label}</span>
                </article>
              ))}
            </div>
          </aside>
        </div>
      </section>

      <MetricStrip items={metrics} />

      <section className="content-section">
        <SectionHeading
          eyebrow="Core capabilities"
          title="A homepage that explains the system in one scan."
        />
        <div className="feature-grid">
          {featureCards.map((card) => (
            <article key={card.title} className="feature-card">
              <p className="feature-card__eyebrow">{card.eyebrow}</p>
              <h3>{card.title}</h3>
              <p>{card.copy}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="content-section split-layout">
        <SectionHeading
          eyebrow="Catalog preview"
          title="Show what a managed video library feels like."
          text="The catalog now uses server-backed filtering, sorting, and pagination so the browsing flow can scale beyond a fixed demo list."
        />
        <div className="library-browser">
          <div className="library-toolbar">
            <label className="search-field">
              <span>Search library</span>
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search title, tags, or description"
              />
            </label>

            <div className="chip-row" aria-label="Category filters">
              {categories.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={item === category ? 'chip chip--active' : 'chip'}
                  onClick={() => setCategory(item)}
                >
                  {item}
                </button>
              ))}
            </div>

            <div className="chip-row" aria-label="Status filters">
              {statusOptions.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={item === status ? 'chip chip--active' : 'chip'}
                  onClick={() => setStatus(item)}
                >
                  {item === 'All' ? 'All statuses' : item}
                </button>
              ))}
            </div>

            <div className="tag-list tag-list--plain">
              {searchTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  className="tag-chip"
                  onClick={() => setQuery(tag)}
                >
                  {tag}
                </button>
              ))}
            </div>

            <div className="toolbar-row">
              <label className="search-field search-field--compact">
                <span>Sort results</span>
                <select
                  value={sortBy}
                  onChange={(event) => setSortBy(event.target.value as CatalogSort)}
                >
                  <option value="featured">Featured first</option>
                  <option value="title">Title A-Z</option>
                  <option value="duration">Shortest first</option>
                  <option value="newest">Newest uploads</option>
                </select>
              </label>

              <label className="search-field search-field--compact">
                <span>Items per page</span>
                <select
                  value={pageSize}
                  onChange={(event) => setPageSize(Number(event.target.value))}
                >
                  <option value="3">3</option>
                  <option value="6">6</option>
                  <option value="9">9</option>
                </select>
              </label>
            </div>
          </div>

          {loading ? <p className="status-copy">Loading library...</p> : null}
          {error ? <p className="status-copy">{error}</p> : null}

          {!loading && !error ? (
            <>
              <div className="library-summary">
                <p className="status-copy">
                  {pageInfo.totalItems} results available. Page {pageInfo.page} of {pageInfo.totalPages}.
                </p>
                <div className="pagination-controls">
                  <button
                    type="button"
                    className="secondary-action button-reset"
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                    disabled={pageInfo.page <= 1}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className="secondary-action button-reset"
                    onClick={() => setPage((current) => Math.min(pageInfo.totalPages, current + 1))}
                    disabled={pageInfo.page >= pageInfo.totalPages}
                  >
                    Next
                  </button>
                </div>
              </div>
              {library.length > 0 ? (
                <div className="library-stack">
                  {library.map((video) => (
                    <VideoCard
                      key={video.id}
                      video={video}
                      onOpen={setSelectedVideoId}
                    />
                  ))}
                </div>
              ) : (
                <div className="empty-state">
                  <strong>No videos matched this filter.</strong>
                  <span>Try another category or clear the search phrase.</span>
                </div>
              )}
            </>
          ) : null}
        </div>
      </section>

      <section className="content-section split-layout workflow-section">
        <SectionHeading
          eyebrow="Operational flow"
          title="Mirror the real VLMS lifecycle in the UI."
        />
        <ol className="workflow-list">
          {workflow.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </section>

      <section className="content-section dashboard-section">
        <SectionHeading
          eyebrow="Admin surface"
          title="One dashboard for uploads, moderation, and discovery."
        />
        <div className="dashboard-grid">
          <article className="dashboard-card dashboard-card--wide">
            <div className="dashboard-card__header">
              <h3>Library health</h3>
              <span>Updated 5 min ago</span>
            </div>
            <ProgressList items={adminHealth} />
          </article>

          <article className="dashboard-card">
            <div className="dashboard-card__header">
              <h3>Search behavior</h3>
              <span>Popular</span>
            </div>
            <ul className="tag-list">
              {searchTags.map((tag) => (
                <li key={tag}>{tag}</li>
              ))}
            </ul>
          </article>

          <article className="dashboard-card">
            <div className="dashboard-card__header">
              <h3>User roles</h3>
              <span>Access policy</span>
            </div>
            <div className="role-list">
              {roleItems.map((role) => (
                <p key={role.title}>
                  <strong>{role.title}</strong>
                  <span>{role.detail}</span>
                </p>
              ))}
            </div>
          </article>
        </div>
      </section>

      <section className="cta-banner">
        <div>
          <p className="eyebrow">Next step</p>
          <h2>Move from concept pages into connected user journeys.</h2>
        </div>
        <Link className="primary-action" to="/upload">
          Build upload flow
        </Link>
      </section>
    </main>
  )
}