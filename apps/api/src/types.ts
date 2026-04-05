export type AccentTheme = 'sunrise' | 'lagoon' | 'ember'

export type Visibility = 'Public' | 'Private review' | 'Draft'

export type VideoStatus = 'ready' | 'review' | 'processing' | 'draft'

export type CatalogSort = 'featured' | 'title' | 'duration' | 'newest'

export type StageState = 'done' | 'active' | 'pending'

export type MetricItem = {
  value: string
  label: string
}

export type ProgressItem = {
  label: string
  widthClass: string
}

export type Chapter = {
  time: string
  title: string
}

export type StoredAsset = {
  fileName: string
  originalName: string
  mimeType: string
  sizeBytes: number
  streamPath: string
}

export type VideoRecord = {
  id: string
  title: string
  description: string
  category: string
  duration: string
  visibility: Visibility
  status: VideoStatus
  accent: AccentTheme
  tags: string[]
  language: string
  uploadedBy: string
  featured: boolean
  chapters: Chapter[]
  relatedIds: string[]
  asset?: StoredAsset
}

export type UploadInput = {
  title: string
  description: string
  category: string
  visibility: Visibility
  tags: string[]
  duration: string
  language: string
  uploadedBy: string
}

export type UploadSessionStatus = 'active' | 'completed' | 'failed'

export type UploadSessionRecord = {
  id: string
  fileName: string
  mimeType: string
  totalBytes: number
  receivedBytes: number
  tempFilePath: string
  metadata: UploadInput
  status: UploadSessionStatus
  createdAt: string
  updatedAt: string
}

export type ProcessingJobStatus = 'queued' | 'running' | 'completed' | 'failed'

export type ProcessingJobStage =
  | 'queued'
  | 'analyzing'
  | 'transcoding'
  | 'packaging'
  | 'finalizing'
  | 'completed'
  | 'failed'

export type ProcessingArtifactStatus = 'pending' | 'ready' | 'failed'

export type ProcessingArtifactKind =
  | 'source'
  | 'thumbnail'
  | 'hls-manifest'
  | 'hls-variant-manifest'
  | 'hls-segment'

export type ProcessingArtifactRecord = {
  id: string
  kind: ProcessingArtifactKind
  path: string
  mimeType: string
  status: ProcessingArtifactStatus
}

export type FfmpegTask = {
  name: string
  args: string[]
  outputPath: string
}

export type ProcessingTaskModel = {
  version: 'v1'
  sourcePath: string
  workingDirectory: string
  hlsDirectory: string
  thumbnailPath: string
  ffmpegTasks: FfmpegTask[]
}

export type ProcessingJobRecord = {
  id: string
  videoId: string
  status: ProcessingJobStatus
  stage: ProcessingJobStage
  progress: number
  taskModel: ProcessingTaskModel
  artifacts: ProcessingArtifactRecord[]
  attempts: number
  lastError?: string
  startedAt?: string
  completedAt?: string
  createdAt: string
  updatedAt: string
}

export type QueueItem = {
  title: string
  issue: string
  owner: string
}

export type AuthUser = {
  username: string
  role: 'admin'
}

export type AuthSession = {
  token: string
  refreshToken?: string
  expiresAt: string
  user: AuthUser
}

export type AuthSessionRecord = {
  id: string
  username: string
  role: 'admin'
  refreshTokenHash: string
  refreshExpiresAt: string
  revokedAt?: string
  createdAt: string
  updatedAt: string
}

export type ProcessingJobSnapshot = {
  queued: number
  running: number
  failed: number
  completed: number
}

export type ActivityRecord = {
  id: string
  message: string
  detail: string
  tone: 'info' | 'success' | 'warning'
  createdAt: string
}

export type PageInfo = {
  page: number
  pageSize: number
  totalItems: number
  totalPages: number
}

export type CatalogFilters = {
  query?: string
  category?: string
  status?: VideoStatus | 'All'
  sortBy?: CatalogSort
  page?: number
  pageSize?: number
}

export type HomeData = {
  metrics: MetricItem[]
  library: VideoRecord[]
  categories: string[]
  statusOptions: Array<VideoStatus | 'All'>
  pageInfo: PageInfo
  searchTags: string[]
  adminHealth: ProgressItem[]
  queueSummary: string
}

export type UploadOverview = {
  recentUploads: VideoRecord[]
  processingStages: Array<{ name: string; state: StageState }>
}

export type PlayerData = {
  selectedVideo: VideoRecord
  relatedVideos: VideoRecord[]
}

export type AdminData = {
  stats: MetricItem[]
  adminHealth: ProgressItem[]
  moderationQueue: QueueItem[]
  searchTrends: string[]
  recentUploads: VideoRecord[]
  recentActivity: ActivityRecord[]
}

export type LibraryState = {
  videos: VideoRecord[]
  recentSearches: string[]
  activityLog: ActivityRecord[]
}