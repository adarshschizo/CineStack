import { existsSync } from 'node:fs'
import { appendFile, mkdir, readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import Database from 'better-sqlite3'
import { defaultUploadForm, searchTags, seedVideos } from './seed.js'
import type {
  ActivityRecord,
  AuthSessionRecord,
  LibraryState,
  ProcessingArtifactRecord,
  ProcessingJobSnapshot,
  StoredAsset,
  UploadSessionRecord,
  UploadSessionStatus,
  UploadInput,
  VideoRecord,
  VideoStatus,
  ProcessingJobRecord,
  ProcessingJobStatus,
  ProcessingJobStage,
  ProcessingTaskModel,
} from './types.js'

export function getStoragePaths() {
  const baseDirectory = process.env.VLMS_DATA_DIR?.trim() || path.resolve(process.cwd(), 'data')
  const databasePath = process.env.VLMS_DB_PATH?.trim() || path.join(baseDirectory, 'library.db')

  return {
    dataDirectory: baseDirectory,
    statePath: path.join(baseDirectory, 'library-state.json'),
    databasePath,
    uploadsDirectory: path.join(baseDirectory, 'uploads'),
    uploadSessionsDirectory: path.join(baseDirectory, 'upload-sessions'),
  }
}

type VideoRow = {
  id: string
  title: string
  description: string
  category: string
  duration: string
  visibility: string
  status: string
  accent: string
  language: string
  uploaded_by: string
  featured: number
  tags_json: string
  chapters_json: string
  related_ids_json: string
  asset_json: string | null
}

type UploadSessionRow = {
  id: string
  file_name: string
  mime_type: string
  total_bytes: number
  received_bytes: number
  temp_file_path: string
  metadata_json: string
  status: UploadSessionStatus
  created_at: string
  updated_at: string
}

type ProcessingJobRow = {
  id: string
  video_id: string
  status: ProcessingJobStatus
  stage: ProcessingJobStage
  progress: number
  task_model_json: string
  artifacts_json: string
  attempts: number
  last_error: string | null
  started_at: string | null
  completed_at: string | null
  created_at: string
  updated_at: string
}

type AuthSessionRow = {
  id: string
  username: string
  role: 'admin'
  refresh_token_hash: string
  refresh_expires_at: string
  revoked_at: string | null
  created_at: string
  updated_at: string
}

let database: Database.Database | null = null
let initializationPromise: Promise<void> | null = null
let cachedState: LibraryState | null = null

function cloneAsset(asset?: StoredAsset) {
  return asset ? { ...asset } : undefined
}

function cloneVideo(video: VideoRecord): VideoRecord {
  return {
    ...video,
    tags: [...video.tags],
    chapters: video.chapters.map((chapter) => ({ ...chapter })),
    relatedIds: [...video.relatedIds],
    asset: cloneAsset(video.asset),
  }
}

function cloneState(state: LibraryState): LibraryState {
  return {
    videos: state.videos.map(cloneVideo),
    recentSearches: [...state.recentSearches],
    activityLog: state.activityLog.map((entry) => ({ ...entry })),
  }
}

function makeActivity(message: string, detail: string, tone: ActivityRecord['tone'] = 'info'): ActivityRecord {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    message,
    detail,
    tone,
    createdAt: new Date().toISOString(),
  }
}

function initialActivityLog(videos: VideoRecord[]): ActivityRecord[] {
  const topItems = videos.slice(0, 4)

  return [
    makeActivity('Seed catalog loaded', `${videos.length} demo videos are ready for browsing.`, 'success'),
    ...topItems.map((video) =>
      makeActivity(
        `${video.title} available`,
        `${video.category} | ${video.visibility} | ${video.status}`,
        video.status === 'ready' ? 'success' : 'info',
      ),
    ),
  ]
}

function createSeedState(): LibraryState {
  return {
    videos: seedVideos.map(cloneVideo),
    recentSearches: [...searchTags],
    activityLog: initialActivityLog(seedVideos),
  }
}

function normalizeText(value: string) {
  return value.trim().toLowerCase()
}

function accentFor(category: string): VideoRecord['accent'] {
  const normalized = normalizeText(category)

  if (normalized.includes('market') || normalized.includes('ops')) {
    return 'lagoon'
  }

  if (normalized.includes('doc') || normalized.includes('archive')) {
    return 'ember'
  }

  return 'sunrise'
}

function makeId(title: string) {
  return normalizeText(title)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function safeJsonParse<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T
  } catch {
    return fallback
  }
}

function toVideoRow(video: VideoRecord): VideoRow {
  return {
    id: video.id,
    title: video.title,
    description: video.description,
    category: video.category,
    duration: video.duration,
    visibility: video.visibility,
    status: video.status,
    accent: video.accent,
    language: video.language,
    uploaded_by: video.uploadedBy,
    featured: video.featured ? 1 : 0,
    tags_json: JSON.stringify(video.tags),
    chapters_json: JSON.stringify(video.chapters),
    related_ids_json: JSON.stringify(video.relatedIds),
    asset_json: video.asset ? JSON.stringify(video.asset) : null,
  }
}

function fromVideoRow(row: VideoRow): VideoRecord {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category,
    duration: row.duration,
    visibility: row.visibility as VideoRecord['visibility'],
    status: row.status as VideoStatus,
    accent: row.accent as VideoRecord['accent'],
    tags: safeJsonParse(row.tags_json, [] as string[]),
    language: row.language,
    uploadedBy: row.uploaded_by,
    featured: row.featured === 1,
    chapters: safeJsonParse(row.chapters_json, [] as VideoRecord['chapters']),
    relatedIds: safeJsonParse(row.related_ids_json, [] as string[]),
    asset: row.asset_json ? safeJsonParse(row.asset_json, undefined as StoredAsset | undefined) : undefined,
  }
}

function parseAssetFileName(assetJson: string | null) {
  if (!assetJson) {
    return ''
  }

  const parsed = safeJsonParse(assetJson, {} as Partial<StoredAsset>)
  return typeof parsed.fileName === 'string' ? parsed.fileName : ''
}

function fromUploadSessionRow(row: UploadSessionRow): UploadSessionRecord {
  return {
    id: row.id,
    fileName: row.file_name,
    mimeType: row.mime_type,
    totalBytes: row.total_bytes,
    receivedBytes: row.received_bytes,
    tempFilePath: row.temp_file_path,
    metadata: safeJsonParse(row.metadata_json, defaultUploadForm),
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function fromProcessingJobRow(row: ProcessingJobRow): ProcessingJobRecord {
  const taskModel = safeJsonParse(row.task_model_json, {
    version: 'v1',
    sourcePath: '',
    workingDirectory: '',
    hlsDirectory: '',
    thumbnailPath: '',
    ffmpegTasks: [],
  } as ProcessingTaskModel)

  const artifacts = safeJsonParse(row.artifacts_json, [] as ProcessingArtifactRecord[])

  return {
    id: row.id,
    videoId: row.video_id,
    status: row.status,
    stage: row.stage,
    progress: Math.max(0, Math.min(100, row.progress)),
    taskModel,
    artifacts,
    attempts: row.attempts,
    lastError: row.last_error || undefined,
    startedAt: row.started_at || undefined,
    completedAt: row.completed_at || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function fromAuthSessionRow(row: AuthSessionRow): AuthSessionRecord {
  return {
    id: row.id,
    username: row.username,
    role: row.role,
    refreshTokenHash: row.refresh_token_hash,
    refreshExpiresAt: row.refresh_expires_at,
    revokedAt: row.revoked_at || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function ensureColumn(db: Database.Database, table: string, columnName: string, definition: string) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>

  if (columns.some((column) => column.name === columnName)) {
    return
  }

  db.exec(`ALTER TABLE ${table} ADD COLUMN ${columnName} ${definition}`)
}

function ensureProcessingJobsSchema(db: Database.Database) {
  ensureColumn(db, 'processing_jobs', 'stage', "TEXT NOT NULL DEFAULT 'queued'")
  ensureColumn(db, 'processing_jobs', 'progress', 'INTEGER NOT NULL DEFAULT 0')
  ensureColumn(db, 'processing_jobs', 'task_model_json', "TEXT NOT NULL DEFAULT '{}'")
  ensureColumn(db, 'processing_jobs', 'artifacts_json', "TEXT NOT NULL DEFAULT '[]'")
  ensureColumn(db, 'processing_jobs', 'started_at', 'TEXT')
  ensureColumn(db, 'processing_jobs', 'completed_at', 'TEXT')
}

function openDatabase() {
  if (database) {
    return database
  }

  const { databasePath } = getStoragePaths()
  database = new Database(databasePath)
  database.pragma('journal_mode = WAL')
  database.pragma('foreign_keys = ON')

  database.exec(`
    CREATE TABLE IF NOT EXISTS videos (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      duration TEXT NOT NULL,
      visibility TEXT NOT NULL,
      status TEXT NOT NULL,
      accent TEXT NOT NULL,
      language TEXT NOT NULL,
      uploaded_by TEXT NOT NULL,
      featured INTEGER NOT NULL,
      tags_json TEXT NOT NULL,
      chapters_json TEXT NOT NULL,
      related_ids_json TEXT NOT NULL,
      asset_json TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS recent_searches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      term TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS activity_log (
      id TEXT PRIMARY KEY,
      message TEXT NOT NULL,
      detail TEXT NOT NULL,
      tone TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS upload_sessions (
      id TEXT PRIMARY KEY,
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      total_bytes INTEGER NOT NULL,
      received_bytes INTEGER NOT NULL,
      temp_file_path TEXT NOT NULL,
      metadata_json TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS processing_jobs (
      id TEXT PRIMARY KEY,
      video_id TEXT NOT NULL,
      status TEXT NOT NULL,
      stage TEXT NOT NULL,
      progress INTEGER NOT NULL,
      task_model_json TEXT NOT NULL,
      artifacts_json TEXT NOT NULL,
      attempts INTEGER NOT NULL,
      last_error TEXT,
      started_at TEXT,
      completed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS auth_sessions (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL,
      role TEXT NOT NULL,
      refresh_token_hash TEXT NOT NULL,
      refresh_expires_at TEXT NOT NULL,
      revoked_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `)

  ensureProcessingJobsSchema(database)

  return database
}

function insertVideo(db: Database.Database, video: VideoRecord) {
  const row = toVideoRow(video)

  db.prepare(
    `INSERT INTO videos (
      id, title, description, category, duration, visibility, status, accent, language,
      uploaded_by, featured, tags_json, chapters_json, related_ids_json, asset_json, created_at
    ) VALUES (
      @id, @title, @description, @category, @duration, @visibility, @status, @accent, @language,
      @uploaded_by, @featured, @tags_json, @chapters_json, @related_ids_json, @asset_json, @created_at
    )`,
  ).run({ ...row, created_at: new Date().toISOString() })
}

function insertActivity(db: Database.Database, activity: ActivityRecord) {
  db.prepare(
    `INSERT INTO activity_log (id, message, detail, tone, created_at)
     VALUES (@id, @message, @detail, @tone, @createdAt)`,
  ).run(activity)

  db.prepare(
    `DELETE FROM activity_log
     WHERE id NOT IN (
       SELECT id FROM activity_log ORDER BY datetime(created_at) DESC LIMIT 12
     )`,
  ).run()
}

function insertSearch(db: Database.Database, term: string) {
  db.prepare('INSERT INTO recent_searches (term, created_at) VALUES (?, ?)').run(term, new Date().toISOString())

  db.prepare(
    `DELETE FROM recent_searches
     WHERE id NOT IN (
       SELECT id FROM recent_searches ORDER BY id DESC LIMIT 8
     )`,
  ).run()
}

function hydrateFromState(db: Database.Database, state: LibraryState) {
  const transaction = db.transaction(() => {
    db.prepare('DELETE FROM videos').run()
    db.prepare('DELETE FROM recent_searches').run()
    db.prepare('DELETE FROM activity_log').run()

    state.videos.forEach((video) => insertVideo(db, video))
    state.recentSearches.forEach((term) => insertSearch(db, term))
    state.activityLog.forEach((activity) => insertActivity(db, activity))
  })

  transaction()
}

async function ensureDatabaseReady() {
  if (initializationPromise) {
    return initializationPromise
  }

  initializationPromise = (async () => {
    const { dataDirectory, statePath, uploadSessionsDirectory } = getStoragePaths()
    await mkdir(dataDirectory, { recursive: true })
    await mkdir(uploadSessionsDirectory, { recursive: true })
    const db = openDatabase()

    const existingCount = db.prepare('SELECT COUNT(*) as count FROM videos').get() as { count: number }

    if (existingCount.count > 0) {
      return
    }

    if (existsSync(statePath)) {
      try {
        const raw = await readFile(statePath, 'utf8')
        const parsed = JSON.parse(raw) as Partial<LibraryState>
        const seedState = createSeedState()
        const migrated: LibraryState = {
          videos: Array.isArray(parsed.videos) ? parsed.videos.map(cloneVideo) : seedState.videos,
          recentSearches:
            Array.isArray(parsed.recentSearches) && parsed.recentSearches.length > 0
              ? parsed.recentSearches.map((item) => String(item))
              : seedState.recentSearches,
          activityLog:
            Array.isArray(parsed.activityLog) && parsed.activityLog.length > 0
              ? parsed.activityLog.map((entry) => ({
                  id: String(entry.id),
                  message: String(entry.message),
                  detail: String(entry.detail),
                  tone: entry.tone === 'warning' ? 'warning' : entry.tone === 'success' ? 'success' : 'info',
                  createdAt: typeof entry.createdAt === 'string' ? entry.createdAt : new Date().toISOString(),
                }))
              : seedState.activityLog,
        }

        hydrateFromState(db, migrated)
        return
      } catch {
        // Fall through to seed data when legacy JSON cannot be parsed.
      }
    }

    hydrateFromState(db, createSeedState())
  })()

  return initializationPromise
}

export async function loadState() {
  if (cachedState) {
    return cloneState(cachedState)
  }

  await ensureDatabaseReady()
  const db = openDatabase()

  const rows = db
    .prepare('SELECT * FROM videos ORDER BY datetime(created_at) DESC')
    .all() as VideoRow[]

  const recentSearchRows = db
    .prepare('SELECT term FROM recent_searches ORDER BY id DESC LIMIT 8')
    .all() as Array<{ term: string }>

  const activityRows = db
    .prepare('SELECT id, message, detail, tone, created_at as createdAt FROM activity_log ORDER BY datetime(created_at) DESC LIMIT 12')
    .all() as ActivityRecord[]

  cachedState = {
    videos: rows.map(fromVideoRow),
    recentSearches: recentSearchRows.map((row) => row.term),
    activityLog: activityRows,
  }

  return cloneState(cachedState)
}

export async function appendSearch(term: string) {
  const value = term.trim()

  if (!value) {
    return loadState()
  }

  await ensureDatabaseReady()
  const db = openDatabase()
  insertSearch(db, value)
  insertActivity(db, makeActivity('Catalog search performed', `Search term: ${value}`, 'info'))
  cachedState = null
  return loadState()
}

export async function createVideo(input: UploadInput, asset?: StoredAsset) {
  const state = await loadState()
  const title = input.title.trim() || defaultUploadForm.title
  const created: VideoRecord = {
    id: makeId(`${title}-${Date.now()}`),
    title,
    description: input.description.trim(),
    category: input.category.trim() || 'General',
    duration: input.duration.trim() || '12 min',
    visibility: input.visibility,
    status: 'review',
    accent: accentFor(input.category),
    tags: input.tags.map((tag) => tag.trim()).filter(Boolean),
    language: input.language.trim() || 'English',
    uploadedBy: input.uploadedBy.trim() || 'Uploader',
    featured: false,
    chapters: [
      { time: '00:00', title: 'Intro segment' },
      { time: '03:30', title: 'Core content' },
      { time: '08:40', title: 'Closing summary' },
    ],
    relatedIds: state.videos.slice(0, 2).map((video) => video.id),
    asset: cloneAsset(asset),
  }

  await ensureDatabaseReady()
  const db = openDatabase()
  insertVideo(db, created)
  insertSearch(db, title)
  insertActivity(
    db,
    makeActivity(
      'Video uploaded',
      asset
        ? `${created.title} was added with source file ${asset.originalName}.`
        : `${created.title} was created from metadata only.`,
      'success',
    ),
  )

  cachedState = null
  return cloneVideo(created)
}

export async function updateVideoStatus(videoId: string, status: VideoStatus) {
  await ensureDatabaseReady()
  const db = openDatabase()
  const row = db.prepare('SELECT * FROM videos WHERE id = ? LIMIT 1').get(videoId) as VideoRow | undefined

  if (!row) {
    return null
  }

  const target = fromVideoRow(row)
  const previousStatus = target.status
  target.status = status

  db.prepare('UPDATE videos SET status = ? WHERE id = ?').run(status, videoId)
  insertActivity(
    db,
    makeActivity(
      'Video status updated',
      `${target.title} moved from ${previousStatus} to ${status}.`,
      status === 'ready' ? 'success' : 'info',
    ),
  )

  cachedState = null
  return cloneVideo(target)
}

export async function listStoredAssetFileNames() {
  await ensureDatabaseReady()
  const db = openDatabase()
  const rows = db
    .prepare('SELECT asset_json FROM videos WHERE asset_json IS NOT NULL')
    .all() as Array<{ asset_json: string | null }>

  return Array.from(new Set(rows.map((row) => parseAssetFileName(row.asset_json)).filter(Boolean)))
}

export async function createUploadSessionRecord(input: {
  id: string
  fileName: string
  mimeType: string
  totalBytes: number
  metadata: UploadInput
}) {
  await ensureDatabaseReady()
  const db = openDatabase()
  const { uploadSessionsDirectory } = getStoragePaths()
  await mkdir(uploadSessionsDirectory, { recursive: true })

  const tempFilePath = path.join(uploadSessionsDirectory, `${input.id}.part`)
  const now = new Date().toISOString()

  db.prepare(
    `INSERT INTO upload_sessions (
      id, file_name, mime_type, total_bytes, received_bytes, temp_file_path, metadata_json, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    input.id,
    input.fileName,
    input.mimeType,
    input.totalBytes,
    0,
    tempFilePath,
    JSON.stringify(input.metadata),
    'active',
    now,
    now,
  )

  return fromUploadSessionRow({
    id: input.id,
    file_name: input.fileName,
    mime_type: input.mimeType,
    total_bytes: input.totalBytes,
    received_bytes: 0,
    temp_file_path: tempFilePath,
    metadata_json: JSON.stringify(input.metadata),
    status: 'active',
    created_at: now,
    updated_at: now,
  })
}

export async function getUploadSessionRecord(sessionId: string) {
  await ensureDatabaseReady()
  const db = openDatabase()
  const row = db
    .prepare('SELECT * FROM upload_sessions WHERE id = ? LIMIT 1')
    .get(sessionId) as UploadSessionRow | undefined

  return row ? fromUploadSessionRow(row) : null
}

export async function appendUploadSessionChunk(sessionId: string, chunk: Buffer) {
  await ensureDatabaseReady()
  const db = openDatabase()
  const row = db
    .prepare('SELECT * FROM upload_sessions WHERE id = ? LIMIT 1')
    .get(sessionId) as UploadSessionRow | undefined

  if (!row) {
    return null
  }

  await appendFile(row.temp_file_path, chunk)

  const nextBytes = row.received_bytes + chunk.byteLength
  const now = new Date().toISOString()

  db.prepare('UPDATE upload_sessions SET received_bytes = ?, updated_at = ? WHERE id = ?')
    .run(nextBytes, now, sessionId)

  return {
    ...fromUploadSessionRow(row),
    receivedBytes: nextBytes,
    updatedAt: now,
  }
}

export async function completeUploadSessionRecord(sessionId: string) {
  await ensureDatabaseReady()
  const db = openDatabase()
  const row = db
    .prepare('SELECT * FROM upload_sessions WHERE id = ? LIMIT 1')
    .get(sessionId) as UploadSessionRow | undefined

  if (!row) {
    return null
  }

  const now = new Date().toISOString()
  db.prepare('UPDATE upload_sessions SET status = ?, updated_at = ? WHERE id = ?')
    .run('completed', now, sessionId)

  return {
    ...fromUploadSessionRow(row),
    status: 'completed',
    updatedAt: now,
  }
}

export async function failUploadSessionRecord(sessionId: string) {
  await ensureDatabaseReady()
  const db = openDatabase()
  const row = db
    .prepare('SELECT * FROM upload_sessions WHERE id = ? LIMIT 1')
    .get(sessionId) as UploadSessionRow | undefined

  if (!row) {
    return null
  }

  const now = new Date().toISOString()
  db.prepare('UPDATE upload_sessions SET status = ?, updated_at = ? WHERE id = ?')
    .run('failed', now, sessionId)

  return {
    ...fromUploadSessionRow(row),
    status: 'failed',
    updatedAt: now,
  }
}

function buildProcessingTaskModel(videoId: string, sourcePath: string): ProcessingTaskModel {
  const { uploadsDirectory } = getStoragePaths()
  const workingDirectory = path.join(uploadsDirectory, 'processed', videoId)
  const hlsDirectory = path.join(workingDirectory, 'hls')
  const thumbnailPath = path.join(workingDirectory, 'thumbnail.jpg')
  const renditions = [
    {
      name: '720p',
      height: 720,
      bitrate: '2800k',
      audioBitrate: '128k',
      bandwidth: 3200000,
    },
    {
      name: '480p',
      height: 480,
      bitrate: '1400k',
      audioBitrate: '96k',
      bandwidth: 1700000,
    },
  ]

  const ffmpegTasks = renditions.map((rendition) => {
    const renditionDirectory = path.join(hlsDirectory, rendition.name)

    return {
      name: `package_hls_${rendition.name}`,
      outputPath: path.join(renditionDirectory, 'index.m3u8'),
      args: [
        '-y',
        '-i',
        sourcePath,
        '-vf',
        `scale=-2:${rendition.height}`,
        '-c:v',
        'h264',
        '-preset',
        'veryfast',
        '-g',
        '48',
        '-sc_threshold',
        '0',
        '-c:a',
        'aac',
        '-b:v',
        rendition.bitrate,
        '-b:a',
        rendition.audioBitrate,
        '-f',
        'hls',
        '-hls_time',
        '4',
        '-hls_playlist_type',
        'vod',
        '-hls_segment_filename',
        path.join(renditionDirectory, 'segment_%03d.ts'),
        path.join(renditionDirectory, 'index.m3u8'),
      ],
    }
  })

  return {
    version: 'v1',
    sourcePath,
    workingDirectory,
    hlsDirectory,
    thumbnailPath,
    ffmpegTasks: [
      {
        name: 'generate_thumbnail',
        outputPath: thumbnailPath,
        args: ['-y', '-i', sourcePath, '-ss', '00:00:02.000', '-vframes', '1', thumbnailPath],
      },
      ...ffmpegTasks,
    ],
  }
}

function buildProcessingArtifacts(taskModel: ProcessingTaskModel): ProcessingArtifactRecord[] {
  const videoId = path.basename(taskModel.workingDirectory)
  const mediaBasePath = `/media/processed/${videoId}`
  const renditionManifests = ['720p', '480p'].map((renditionName) => ({
    id: `hls_${renditionName}_manifest`,
    kind: 'hls-variant-manifest' as const,
    path: `${mediaBasePath}/hls/${renditionName}/index.m3u8`,
    mimeType: 'application/vnd.apple.mpegurl',
  }))

  return [
    {
      id: 'thumbnail',
      kind: 'thumbnail',
      path: `${mediaBasePath}/thumbnail.jpg`,
      mimeType: 'image/jpeg',
      status: 'pending',
    },
    {
      id: 'hls_master_manifest',
      kind: 'hls-manifest',
      path: `${mediaBasePath}/hls/master.m3u8`,
      mimeType: 'application/vnd.apple.mpegurl',
      status: 'pending',
    },
    ...renditionManifests.map((artifact) => ({
      ...artifact,
      status: 'pending' as const,
    })),
    {
      id: 'hls_segments',
      kind: 'hls-segment',
      path: `${mediaBasePath}/hls/*/segment_%03d.ts`,
      mimeType: 'video/mp2t',
      status: 'pending',
    },
  ]
}

function markArtifactsReady(
  artifacts: ProcessingArtifactRecord[],
  kinds: Array<ProcessingArtifactRecord['kind']>,
): ProcessingArtifactRecord[] {
  return artifacts.map((artifact) =>
    kinds.includes(artifact.kind) ? { ...artifact, status: 'ready' } : { ...artifact },
  )
}

export async function createProcessingJobRecord(videoId: string, sourcePath: string) {
  await ensureDatabaseReady()
  const db = openDatabase()
  const now = new Date().toISOString()
  const id = `${videoId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  const taskModel = buildProcessingTaskModel(videoId, sourcePath)
  const artifacts = buildProcessingArtifacts(taskModel)

  db.prepare(
    `INSERT INTO processing_jobs (
      id, video_id, status, stage, progress, task_model_json, artifacts_json,
      attempts, last_error, started_at, completed_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    videoId,
    'queued',
    'queued',
    0,
    JSON.stringify(taskModel),
    JSON.stringify(artifacts),
    0,
    null,
    null,
    null,
    now,
    now,
  )

  return fromProcessingJobRow({
    id,
    video_id: videoId,
    status: 'queued',
    stage: 'queued',
    progress: 0,
    task_model_json: JSON.stringify(taskModel),
    artifacts_json: JSON.stringify(artifacts),
    attempts: 0,
    last_error: null,
    started_at: null,
    completed_at: null,
    created_at: now,
    updated_at: now,
  })
}

export async function claimQueuedProcessingJobs(limit = 3): Promise<ProcessingJobRecord[]> {
  await ensureDatabaseReady()
  const db = openDatabase()
  const now = new Date().toISOString()

  const rows = db.prepare(
    `SELECT * FROM processing_jobs WHERE status = 'queued' ORDER BY datetime(created_at) ASC LIMIT ?`,
  ).all(limit) as ProcessingJobRow[]

  const tx = db.transaction((selected: ProcessingJobRow[]) => {
    selected.forEach((row) => {
      db.prepare(
        `UPDATE processing_jobs
         SET status = 'running', stage = 'analyzing', progress = 10,
             attempts = attempts + 1, started_at = COALESCE(started_at, ?), updated_at = ?
         WHERE id = ?`,
      ).run(now, now, row.id)
    })
  })

  tx(rows)

  return rows.map((row) => ({
    ...fromProcessingJobRow(row),
    status: 'running' as const,
    stage: 'analyzing' as const,
    progress: 10,
    attempts: row.attempts + 1,
    startedAt: row.started_at || now,
    updatedAt: now,
  }))
}

export async function updateProcessingJobProgress(
  jobId: string,
  stage: ProcessingJobStage,
  progress: number,
  artifacts?: ProcessingArtifactRecord[],
) {
  await ensureDatabaseReady()
  const db = openDatabase()
  const now = new Date().toISOString()
  const clampedProgress = Math.max(0, Math.min(100, Math.round(progress)))

  if (artifacts) {
    db.prepare(
      `UPDATE processing_jobs
       SET stage = ?, progress = ?, artifacts_json = ?, updated_at = ?
       WHERE id = ?`,
    ).run(stage, clampedProgress, JSON.stringify(artifacts), now, jobId)
    return
  }

  db.prepare(
    `UPDATE processing_jobs
     SET stage = ?, progress = ?, updated_at = ?
     WHERE id = ?`,
  ).run(stage, clampedProgress, now, jobId)
}

export async function completeProcessingJobRecord(jobId: string, artifacts?: ProcessingArtifactRecord[]) {
  await ensureDatabaseReady()
  const db = openDatabase()
  const now = new Date().toISOString()
  const artifactsValue = artifacts ? JSON.stringify(artifacts) : undefined

  if (artifactsValue) {
    db.prepare(
      `UPDATE processing_jobs
       SET status = 'completed', stage = 'completed', progress = 100,
           artifacts_json = ?, last_error = NULL, completed_at = ?, updated_at = ?
       WHERE id = ?`,
    ).run(artifactsValue, now, now, jobId)
    return
  }

  db.prepare(
    `UPDATE processing_jobs
     SET status = 'completed', stage = 'completed', progress = 100,
         last_error = NULL, completed_at = ?, updated_at = ?
     WHERE id = ?`,
  ).run(now, now, jobId)
}

export async function failProcessingJobRecord(jobId: string, errorMessage: string) {
  await ensureDatabaseReady()
  const db = openDatabase()
  const now = new Date().toISOString()

  const row = db
    .prepare('SELECT artifacts_json FROM processing_jobs WHERE id = ? LIMIT 1')
    .get(jobId) as { artifacts_json: string } | undefined

  const failedArtifacts = row
    ? safeJsonParse(row.artifacts_json, [] as ProcessingArtifactRecord[]).map((artifact) =>
        artifact.status === 'pending' ? { ...artifact, status: 'failed' } : artifact,
      )
    : undefined

  db.prepare(
    `UPDATE processing_jobs
     SET status = 'failed', stage = 'failed',
         artifacts_json = COALESCE(?, artifacts_json),
         last_error = ?, completed_at = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    failedArtifacts ? JSON.stringify(failedArtifacts) : null,
    errorMessage.slice(0, 800),
    now,
    now,
    jobId,
  )
}

export async function retryProcessingJobRecord(jobId: string, errorMessage: string) {
  await ensureDatabaseReady()
  const db = openDatabase()
  const now = new Date().toISOString()

  db.prepare(
    `UPDATE processing_jobs
     SET status = 'queued', stage = 'queued', progress = 0,
         last_error = ?, updated_at = ?
     WHERE id = ?`,
  ).run(errorMessage.slice(0, 800), now, jobId)
}

export async function listProcessingJobRecords(limit = 20) {
  await ensureDatabaseReady()
  const db = openDatabase()
  const cappedLimit = Math.max(1, Math.min(100, Math.floor(limit)))
  const rows = db
    .prepare('SELECT * FROM processing_jobs ORDER BY datetime(created_at) DESC LIMIT ?')
    .all(cappedLimit) as ProcessingJobRow[]

  return rows.map(fromProcessingJobRow)
}

export async function getProcessingJobRecord(jobId: string) {
  await ensureDatabaseReady()
  const db = openDatabase()
  const row = db.prepare('SELECT * FROM processing_jobs WHERE id = ? LIMIT 1').get(jobId) as
    | ProcessingJobRow
    | undefined

  return row ? fromProcessingJobRow(row) : null
}

export async function getProcessingJobSnapshot(): Promise<ProcessingJobSnapshot> {
  await ensureDatabaseReady()
  const db = openDatabase()
  const row = db
    .prepare(
      `SELECT
         SUM(CASE WHEN status = 'queued' THEN 1 ELSE 0 END) AS queued,
         SUM(CASE WHEN status = 'running' THEN 1 ELSE 0 END) AS running,
         SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed,
         SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed
       FROM processing_jobs`,
    )
    .get() as {
    queued: number | null
    running: number | null
    failed: number | null
    completed: number | null
  }

  return {
    queued: row.queued ?? 0,
    running: row.running ?? 0,
    failed: row.failed ?? 0,
    completed: row.completed ?? 0,
  }
}

export async function createAuthSessionRecord(input: {
  id: string
  username: string
  role: 'admin'
  refreshTokenHash: string
  refreshExpiresAt: string
}) {
  await ensureDatabaseReady()
  const db = openDatabase()
  const now = new Date().toISOString()

  db.prepare(
    `INSERT INTO auth_sessions (
      id, username, role, refresh_token_hash, refresh_expires_at, revoked_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`,
  ).run(input.id, input.username, input.role, input.refreshTokenHash, input.refreshExpiresAt, now, now)

  return fromAuthSessionRow({
    id: input.id,
    username: input.username,
    role: input.role,
    refresh_token_hash: input.refreshTokenHash,
    refresh_expires_at: input.refreshExpiresAt,
    revoked_at: null,
    created_at: now,
    updated_at: now,
  })
}

export async function getAuthSessionRecord(sessionId: string) {
  await ensureDatabaseReady()
  const db = openDatabase()
  const row = db
    .prepare('SELECT * FROM auth_sessions WHERE id = ? LIMIT 1')
    .get(sessionId) as AuthSessionRow | undefined

  return row ? fromAuthSessionRow(row) : null
}

export async function updateAuthSessionRefreshToken(input: {
  sessionId: string
  refreshTokenHash: string
  refreshExpiresAt: string
}) {
  await ensureDatabaseReady()
  const db = openDatabase()
  const now = new Date().toISOString()

  db.prepare(
    `UPDATE auth_sessions
     SET refresh_token_hash = ?, refresh_expires_at = ?, revoked_at = NULL, updated_at = ?
     WHERE id = ?`,
  ).run(input.refreshTokenHash, input.refreshExpiresAt, now, input.sessionId)
}

export async function revokeAuthSessionRecord(sessionId: string) {
  await ensureDatabaseReady()
  const db = openDatabase()
  const now = new Date().toISOString()

  db.prepare(
    `UPDATE auth_sessions
     SET revoked_at = ?, updated_at = ?
     WHERE id = ?`,
  ).run(now, now, sessionId)
}

export function getPipelineArtifactPreview(job: ProcessingJobRecord) {
  const transcodingArtifacts = markArtifactsReady(job.artifacts, ['thumbnail'])
  const packagedArtifacts = markArtifactsReady(transcodingArtifacts, ['hls-manifest', 'hls-segment'])

  return {
    afterTranscoding: transcodingArtifacts,
    afterPackaging: packagedArtifacts,
  }
}

export async function resetState() {
  const { uploadsDirectory } = getStoragePaths()
  await rm(uploadsDirectory, { recursive: true, force: true })
  await ensureDatabaseReady()

  const db = openDatabase()
  const state = createSeedState()
  state.activityLog = [
    makeActivity('Demo catalog reset', 'Seed videos and searches were restored.', 'warning'),
    ...state.activityLog,
  ]

  hydrateFromState(db, state)
  cachedState = null
  return loadState()
}

export function clearStateCache() {
  cachedState = null
  initializationPromise = null

  if (database) {
    database.close()
    database = null
  }
}