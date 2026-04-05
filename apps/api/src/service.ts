import { moderationQueue, processingStages } from './seed.js'
import { getRuntimeConfig } from './config.js'
import { createMediaStorage } from './media-storage.js'
import { executeProcessingJob } from './processing-worker.js'
import { recordJobDuration, recordJobOutcome } from './telemetry.js'
import { createTraceContext } from './tracing.js'
import {
  appendSearch,
  appendUploadSessionChunk,
  claimQueuedProcessingJobs,
  createAuthSessionRecord,
  completeProcessingJobRecord,
  completeUploadSessionRecord,
  createProcessingJobRecord,
  createUploadSessionRecord,
  createVideo,
  failProcessingJobRecord,
  failUploadSessionRecord,
  getAuthSessionRecord,
  getProcessingJobSnapshot,
  getProcessingJobRecord,
  getUploadSessionRecord,
  listProcessingJobRecords,
  listStoredAssetFileNames,
  loadState,
  revokeAuthSessionRecord,
  retryProcessingJobRecord,
  resetState,
  updateAuthSessionRefreshToken,
  updateProcessingJobProgress,
  updateVideoStatus,
} from './store.js'
import type {
  AdminData,
  CatalogFilters,
  CatalogSort,
  HomeData,
  MetricItem,
  PlayerData,
  ProgressItem,
  QueueItem,
  StoredAsset,
  UploadInput,
  UploadOverview,
  ProcessingArtifactRecord,
  VideoRecord,
  VideoStatus,
} from './types.js'

const widthClasses = ['bar-fill--21', 'bar-fill--34', 'bar-fill--48', 'bar-fill--56', 'bar-fill--68', 'bar-fill--74', 'bar-fill--82', 'bar-fill--91']
const defaultPageSize = 6
const statusOptions: Array<VideoStatus | 'All'> = ['All', 'ready', 'review', 'processing', 'draft']

function normalizeText(value: string) {
  return value.trim().toLowerCase()
}

function widthClassFor(percent: number) {
  if (percent <= 21) return widthClasses[0]
  if (percent <= 34) return widthClasses[1]
  if (percent <= 48) return widthClasses[2]
  if (percent <= 56) return widthClasses[3]
  if (percent <= 68) return widthClasses[4]
  if (percent <= 74) return widthClasses[5]
  if (percent <= 82) return widthClasses[6]
  return widthClasses[7]
}

function cloneVideo(video: VideoRecord): VideoRecord {
  return {
    ...video,
    tags: [...video.tags],
    chapters: video.chapters.map((chapter) => ({ ...chapter })),
    relatedIds: [...video.relatedIds],
    asset: video.asset ? { ...video.asset } : undefined,
  }
}

function buildMetrics(source: VideoRecord[]): MetricItem[] {
  const indexed = source.length
  const ready = source.filter((video) => video.status === 'ready').length
  const privateCount = source.filter((video) => video.visibility !== 'Public').length

  return [
    { value: `${indexed}`, label: 'videos currently indexed' },
    { value: `${ready}`, label: 'assets ready for playback' },
    { value: `${privateCount}`, label: 'private or draft assets' },
  ]
}

function buildHealth(source: VideoRecord[]): ProgressItem[] {
  const total = Math.max(source.length, 1)
  const tagged = Math.round((source.filter((video) => video.tags.length >= 3).length / total) * 100)
  const ready = Math.round((source.filter((video) => video.status === 'ready').length / total) * 100)
  const needsReview = Math.round((source.filter((video) => video.status !== 'ready').length / total) * 100)

  return [
    { label: `Tagged correctly ${tagged}%`, widthClass: widthClassFor(tagged) },
    { label: `Ready for streaming ${ready}%`, widthClass: widthClassFor(ready) },
    { label: `Needs review ${needsReview}%`, widthClass: widthClassFor(needsReview) },
  ]
}

function buildQueue(source: VideoRecord[]): QueueItem[] {
  const derived = source
    .filter((video) => video.status === 'review' || video.status === 'processing' || video.status === 'draft')
    .slice(0, 3)
    .map((video) => ({
      title: video.title,
      issue:
        video.status === 'processing'
          ? 'Transcoding or metadata processing still in progress'
          : video.status === 'review'
            ? 'Awaiting editorial approval before publishing'
            : 'Draft requires metadata and release confirmation',
      owner:
        video.status === 'processing'
          ? 'Media pipeline'
          : video.status === 'review'
            ? 'Editorial review'
            : 'Content ops',
    }))

  return [...derived, ...moderationQueue].slice(0, 4)
}

function categoryList(source: VideoRecord[]) {
  return ['All', ...Array.from(new Set(source.map((video) => video.category))).sort()]
}

function buildSearchTrends(recentSearches: string[], videos: VideoRecord[]) {
  return Array.from(new Set([...recentSearches, ...videos.flatMap((video) => video.tags)])).slice(0, 6)
}

function durationValue(value: string) {
  const match = value.match(/(\d+(?:\.\d+)?)/)
  return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER
}

function applyCatalogFilters(videos: VideoRecord[], filters?: CatalogFilters) {
  const query = normalizeText(filters?.query ?? '')
  const category = filters?.category && filters.category !== 'All' ? filters.category : ''
  const status = filters?.status && filters.status !== 'All' ? filters.status : ''

  return videos.filter((video) => {
    const matchesCategory = category ? video.category === category : true
    const matchesStatus = status ? video.status === status : true
    const matchesQuery =
      !query ||
      normalizeText(video.title).includes(query) ||
      normalizeText(video.description).includes(query) ||
      video.tags.some((tag) => normalizeText(tag).includes(query))

    return matchesCategory && matchesStatus && matchesQuery
  })
}

function sortCatalog(videos: VideoRecord[], sortBy: CatalogSort = 'featured') {
  return [...videos].sort((left, right) => {
    if (sortBy === 'title') {
      return left.title.localeCompare(right.title)
    }

    if (sortBy === 'duration') {
      return durationValue(left.duration) - durationValue(right.duration)
    }

    if (sortBy === 'newest') {
      return 0
    }

    return Number(right.featured) - Number(left.featured) || right.title.localeCompare(left.title)
  })
}

function paginateCatalog(videos: VideoRecord[], page = 1, pageSize = defaultPageSize) {
  const safePageSize = Math.max(1, pageSize)
  const totalItems = videos.length
  const totalPages = Math.max(1, Math.ceil(totalItems / safePageSize))
  const safePage = Math.min(Math.max(1, page), totalPages)
  const start = (safePage - 1) * safePageSize

  return {
    items: videos.slice(start, start + safePageSize),
    pageInfo: {
      page: safePage,
      pageSize: safePageSize,
      totalItems,
      totalPages,
    },
  }
}

export async function getHomeData(filters?: CatalogFilters): Promise<HomeData> {
  if (filters?.query?.trim()) {
    await appendSearch(filters.query)
  }

  const state = await loadState()
  const filteredLibrary = applyCatalogFilters(state.videos, filters)
  const sortedLibrary = sortCatalog(filteredLibrary, filters?.sortBy)
  const { items, pageInfo } = paginateCatalog(sortedLibrary, filters?.page, filters?.pageSize)

  return {
    metrics: buildMetrics(state.videos),
    library: items.map(cloneVideo),
    categories: categoryList(state.videos),
    statusOptions,
    pageInfo,
    searchTags: buildSearchTrends(state.recentSearches, state.videos),
    adminHealth: buildHealth(state.videos),
    queueSummary: `${buildQueue(state.videos).length} items need moderation or processing attention.`,
  }
}

export async function getUploadOverview(): Promise<UploadOverview> {
  const state = await loadState()
  const hasProcessing = state.videos.some((video) => video.status === 'processing')

  return {
    recentUploads: state.videos.slice(0, 4).map(cloneVideo),
    processingStages: processingStages.map((stage) => {
      if (stage.name === 'Transcoding queued' && !hasProcessing) {
        return { ...stage, state: 'done' }
      }

      return { ...stage }
    }),
  }
}

export async function getPlayerData(videoId?: string): Promise<PlayerData | null> {
  const state = await loadState()
  const selectedVideo =
    state.videos.find((video) => video.id === videoId) ??
    state.videos.find((video) => video.featured) ??
    state.videos[0]

  if (!selectedVideo) {
    return null
  }

  const relatedVideos = selectedVideo.relatedIds
    .map((id) => state.videos.find((video) => video.id === id))
    .filter((video): video is VideoRecord => Boolean(video))

  const fallbackRelated = state.videos
    .filter((video) => video.id !== selectedVideo.id && video.category === selectedVideo.category)
    .slice(0, 3)

  return {
    selectedVideo: cloneVideo(selectedVideo),
    relatedVideos: (relatedVideos.length > 0 ? relatedVideos : fallbackRelated).map(cloneVideo),
  }
}

export async function getAdminData(): Promise<AdminData> {
  const state = await loadState()
  const queue = buildQueue(state.videos)
  const readiness = Math.round(
    (state.videos.filter((video) => video.status === 'ready').length / Math.max(state.videos.length, 1)) * 100,
  )

  return {
    stats: [
      { value: `${state.videos.length}`, label: 'videos currently indexed' },
      { value: `${queue.length}`, label: 'assets awaiting approval' },
      { value: `${readiness}%`, label: 'catalog ready for playback' },
    ],
    adminHealth: buildHealth(state.videos),
    moderationQueue: queue,
    searchTrends: buildSearchTrends(state.recentSearches, state.videos),
    recentUploads: state.videos.slice(0, 4).map(cloneVideo),
    recentActivity: state.activityLog.slice(0, 6).map((entry) => ({ ...entry })),
  }
}

export async function listVideos(filters?: CatalogFilters) {
  const state = await loadState()
  return sortCatalog(applyCatalogFilters(state.videos, filters), filters?.sortBy).map(cloneVideo)
}

export async function uploadVideo(input: UploadInput, asset?: StoredAsset) {
  const created = await createVideo(input, asset)

  if (!asset) {
    return created
  }

  const processingState = await updateVideoStatus(created.id, 'processing')
  await createProcessingJobRecord(created.id, asset.streamPath)
  return processingState ?? created
}

export async function changeVideoStatus(videoId: string, status: VideoStatus) {
  return updateVideoStatus(videoId, status)
}

export async function resetDemoData() {
  await resetState()
}

export async function getStoredAssetFileNames() {
  return listStoredAssetFileNames()
}

export async function createUploadSession(input: {
  id: string
  fileName: string
  mimeType: string
  totalBytes: number
  metadata: UploadInput
}) {
  return createUploadSessionRecord(input)
}

export async function getUploadSession(sessionId: string) {
  return getUploadSessionRecord(sessionId)
}

export async function appendUploadChunk(sessionId: string, chunk: Buffer) {
  return appendUploadSessionChunk(sessionId, chunk)
}

export async function completeUploadSession(sessionId: string) {
  return completeUploadSessionRecord(sessionId)
}

export async function failUploadSession(sessionId: string) {
  return failUploadSessionRecord(sessionId)
}

export async function processQueuedJobs(limit = 3) {
  const config = getRuntimeConfig()
  const mediaStorage = createMediaStorage(config)
  await mediaStorage.ensureReady()
  const traceContext = createTraceContext()
  const jobs = await claimQueuedProcessingJobs(limit)
  let processed = 0
  let retried = 0
  let failed = 0

  console.log(
    JSON.stringify({
      level: 'info',
      event: 'jobs.worker_start',
      traceId: traceContext.traceId,
      spanId: traceContext.spanId,
      timestamp: new Date().toISOString(),
      claimed: jobs.length,
    }),
  )

  for (const job of jobs) {
    const startedAt = Date.now()
    try {
      await updateProcessingJobProgress(job.id, 'transcoding', 45)
      const result = await executeProcessingJob({ job, config, mediaStorage })

      const afterTranscoding: ProcessingArtifactRecord[] = result.artifacts.map((artifact) =>
        artifact.kind === 'hls-manifest' || artifact.kind === 'hls-segment'
          ? { ...artifact, status: 'pending' }
          : artifact,
      )

      await updateProcessingJobProgress(job.id, 'packaging', 80, afterTranscoding)
      await updateProcessingJobProgress(job.id, 'finalizing', 95, result.artifacts)
      await updateVideoStatus(job.videoId, 'ready')
      await completeProcessingJobRecord(job.id, result.artifacts)
      recordJobDuration(Date.now() - startedAt)
      recordJobOutcome('processed')
      console.log(
        JSON.stringify({
          level: 'info',
          event: 'jobs.worker_processed',
          traceId: traceContext.traceId,
          jobId: job.id,
          videoId: job.videoId,
          timestamp: new Date().toISOString(),
        }),
      )
      processed += 1
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown processing error'

      if (job.attempts < config.processingMaxAttempts) {
        await retryProcessingJobRecord(job.id, message)
        recordJobOutcome('retried')
        console.log(
          JSON.stringify({
            level: 'warning',
            event: 'jobs.worker_retry',
            traceId: traceContext.traceId,
            jobId: job.id,
            videoId: job.videoId,
            message,
            timestamp: new Date().toISOString(),
          }),
        )
        retried += 1
      } else {
        await failProcessingJobRecord(job.id, message)
        await updateVideoStatus(job.videoId, 'review')
        recordJobDuration(Date.now() - startedAt)
        recordJobOutcome('failed')
        console.error(
          JSON.stringify({
            level: 'error',
            event: 'jobs.worker_failed',
            traceId: traceContext.traceId,
            jobId: job.id,
            videoId: job.videoId,
            message,
            timestamp: new Date().toISOString(),
          }),
        )
        failed += 1
      }
    }
  }

  console.log(
    JSON.stringify({
      level: 'info',
      event: 'jobs.worker_finished',
      traceId: traceContext.traceId,
      spanId: traceContext.spanId,
      timestamp: new Date().toISOString(),
      processed,
      retried,
      failed,
    }),
  )

  return { claimed: jobs.length, processed, retried, failed }
}

export async function listProcessingJobs(limit = 20) {
  return listProcessingJobRecords(limit)
}

export async function getProcessingJob(jobId: string) {
  return getProcessingJobRecord(jobId)
}

export async function getProcessingSnapshot() {
  return getProcessingJobSnapshot()
}

export async function createAuthSession(input: {
  id: string
  username: string
  role: 'admin'
  refreshTokenHash: string
  refreshExpiresAt: string
}) {
  return createAuthSessionRecord(input)
}

export async function getAuthSession(sessionId: string) {
  return getAuthSessionRecord(sessionId)
}

export async function rotateAuthSession(input: {
  sessionId: string
  refreshTokenHash: string
  refreshExpiresAt: string
}) {
  return updateAuthSessionRefreshToken(input)
}

export async function revokeAuthSession(sessionId: string) {
  return revokeAuthSessionRecord(sessionId)
}