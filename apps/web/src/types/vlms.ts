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

export type FeatureCard = {
  eyebrow: string
  title: string
  copy: string
}

export type RoleItem = {
  title: string
  detail: string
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

export type LoginInput = {
  username: string
  password: string
  mfaCode?: string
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

export type ToastMessage = {
  id: string
  tone: 'info' | 'success'
  text: string
}