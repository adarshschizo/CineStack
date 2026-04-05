import crypto from 'node:crypto'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import cors from 'cors'
import express from 'express'
import rateLimit from 'express-rate-limit'
import helmet from 'helmet'
import multer from 'multer'
import { z } from 'zod'
import { getRuntimeConfig } from './config.js'
import {
  appendUploadChunk,
  changeVideoStatus,
  completeUploadSession,
  createAuthSession,
  createUploadSession,
  failUploadSession,
  getAdminData,
  getAuthSession,
  getHomeData,
  getProcessingSnapshot,
  getProcessingJob,
  getPlayerData,
  revokeAuthSession,
  rotateAuthSession,
  getStoredAssetFileNames,
  getUploadSession,
  getUploadOverview,
  listProcessingJobs,
  listVideos,
  processQueuedJobs,
  resetDemoData,
  uploadVideo,
} from './service.js'
import { createMediaStorage } from './media-storage.js'
import { verifyTotp } from './mfa.js'
import { getStoragePaths } from './store.js'
import { recordRequestMetric, renderPrometheusMetrics } from './telemetry.js'
import { createTraceContext } from './tracing.js'
import type { AuthSession, AuthUser, CatalogFilters, UploadInput, VideoStatus } from './types.js'

const videoStatusSchema = z.enum(['ready', 'review', 'processing', 'draft'])

const querySchema = z.object({
  query: z.string().trim().optional(),
  category: z.string().trim().optional(),
  status: z.union([videoStatusSchema, z.literal('All')]).optional(),
  sortBy: z.enum(['featured', 'title', 'duration', 'newest']).optional(),
  page: z.coerce.number().int().min(1).max(999).optional(),
  pageSize: z.coerce.number().int().min(1).max(24).optional(),
})

const uploadSchema: z.ZodType<UploadInput> = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().min(1).max(2000),
  category: z.string().trim().min(1).max(120),
  visibility: z.enum(['Public', 'Private review', 'Draft']),
  tags: z.array(z.string().trim().min(1).max(40)).max(12),
  duration: z.string().trim().min(1).max(40),
  language: z.string().trim().min(1).max(60),
  uploadedBy: z.string().trim().min(1).max(120),
})

const statusSchema = z.object({
  status: videoStatusSchema,
})

const resumableSessionSchema = z.object({
  fileName: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().min(1).max(120),
  totalBytes: z.coerce.number().int().min(1).max(20 * 1024 * 1024 * 1024),
  metadata: uploadSchema,
})

const loginSchema = z.object({
  username: z.string().trim().min(1).max(120),
  password: z.string().min(1).max(120),
  mfaCode: z.string().trim().min(6).max(6).optional(),
})

const refreshSchema = z.object({
  refreshToken: z.string().trim().min(20).max(500),
})

class RequestValidationError extends Error {}

function logInfo(event: string, details: Record<string, unknown>) {
  console.log(
    JSON.stringify({
      level: 'info',
      event,
      timestamp: new Date().toISOString(),
      ...details,
    }),
  )
}

function logError(event: string, details: Record<string, unknown>) {
  console.error(
    JSON.stringify({
      level: 'error',
      event,
      timestamp: new Date().toISOString(),
      ...details,
    }),
  )
}

const allowedMimeTypes = new Set(['video/mp4', 'video/quicktime', 'video/x-matroska', 'video/webm'])

function sanitizeFileName(value: string) {
  return value.replace(/[^a-z0-9.-]+/gi, '-').replace(/-+/g, '-').replace(/^-+|-+$/g, '').toLowerCase()
}

function createUploadMiddleware(destinationDirectory: string) {
  return multer({
    storage: multer.diskStorage({
      destination: (_request, _file, callback) => {
        mkdirSync(destinationDirectory, { recursive: true })
        callback(null, destinationDirectory)
      },
      filename: (_request, file, callback) => {
        const extension = path.extname(file.originalname) || '.bin'
        const baseName = path.basename(file.originalname, extension) || 'upload'
        const safeBaseName = sanitizeFileName(baseName) || 'upload'
        callback(null, `${Date.now()}-${safeBaseName}${extension.toLowerCase()}`)
      },
    }),
    limits: {
      fileSize: 4 * 1024 * 1024 * 1024,
    },
    fileFilter: (_request, file, callback) => {
      if (!allowedMimeTypes.has(file.mimetype)) {
        callback(new RequestValidationError('Unsupported media type. Upload MP4, MOV, MKV, or WebM video files.'))
        return
      }

      callback(null, true)
    },
  })
}

function parseOrThrow<T>(schema: z.ZodSchema<T>, value: unknown): T {
  const parsed = schema.safeParse(value)

  if (!parsed.success) {
    throw new RequestValidationError(
      `Invalid request payload: ${parsed.error.issues[0]?.message || 'unknown validation error'}`,
    )
  }

  return parsed.data
}

function getAuthToken(request: express.Request) {
  const authorization = request.header('authorization')

  if (authorization?.toLowerCase().startsWith('bearer ')) {
    return authorization.slice(7).trim()
  }

  return request.header('x-vlms-auth')?.trim() || ''
}

function createSignedAccessToken(user: AuthUser, sessionId: string, secret: string, expiresAt: string) {
  const payload = Buffer.from(JSON.stringify({ ...user, sid: sessionId, expiresAt }), 'utf8').toString('base64url')
  const signature = crypto.createHmac('sha256', secret).update(payload).digest('base64url')

  return `${payload}.${signature}`
}

function makeRefreshToken(sessionId: string) {
  const random = crypto.randomBytes(24).toString('base64url')
  return `${sessionId}.${random}`
}

function hashRefreshToken(token: string) {
  return crypto.createHash('sha256').update(token).digest('hex')
}

function issueAuthSession(user: AuthUser, secret: string, sessionId: string, refreshToken?: string): AuthSession {
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString()

  return {
    token: createSignedAccessToken(user, sessionId, secret, expiresAt),
    refreshToken,
    expiresAt,
    user,
  }
}

function verifyAuthSession(token: string, secret: string): { user: AuthUser; sessionId: string } | null {
  const [payload, signature] = token.split('.')

  if (!payload || !signature) {
    return null
  }

  const expectedSignature = crypto.createHmac('sha256', secret).update(payload).digest('base64url')

  if (signature.length !== expectedSignature.length) {
    return null
  }

  if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSignature))) {
    return null
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      username?: string
      role?: string
      sid?: string
      expiresAt?: string
    }

    if (
      parsed.role !== 'admin' ||
      typeof parsed.username !== 'string' ||
      typeof parsed.sid !== 'string' ||
      typeof parsed.expiresAt !== 'string'
    ) {
      return null
    }

    if (Number.isNaN(Date.parse(parsed.expiresAt)) || Date.parse(parsed.expiresAt) < Date.now()) {
      return null
    }

    return {
      user: { username: parsed.username, role: 'admin' },
      sessionId: parsed.sid,
    }
  } catch {
    return null
  }
}

async function requireAuth(request: express.Request, response: express.Response, next: express.NextFunction) {
  try {
    const config = getRuntimeConfig()
    const verified = verifyAuthSession(getAuthToken(request), config.authSecret)

    if (!verified) {
      response.status(401).json({ message: 'Sign in to access this resource.' })
      return
    }

    const session = await getAuthSession(verified.sessionId)

    if (!session || session.revokedAt || Date.parse(session.refreshExpiresAt) < Date.now()) {
      response.status(401).json({ message: 'Session is no longer active. Sign in again.' })
      return
    }

    response.locals.authUser = verified.user
    response.locals.authSessionId = verified.sessionId
    next()
  } catch (error) {
    next(error)
  }
}

function readMultipartField(value: unknown) {
  if (Array.isArray(value)) {
    return typeof value[0] === 'string' ? value[0] : ''
  }

  return typeof value === 'string' ? value : ''
}

function readMultipartTags(value: unknown) {
  if (Array.isArray(value)) {
    return value.flatMap((item) => (typeof item === 'string' ? item.split(',') : []))
  }

  if (typeof value === 'string') {
    return value.split(',')
  }

  return []
}

function parseUploadRequest(request: express.Request): { input: UploadInput; hasMultipartFile: boolean } {
  if (request.is('multipart/form-data')) {
    return {
      input: parseOrThrow(uploadSchema, {
        title: readMultipartField(request.body.title),
        description: readMultipartField(request.body.description),
        category: readMultipartField(request.body.category),
        visibility: readMultipartField(request.body.visibility),
        tags: readMultipartTags(request.body.tags).map((tag) => tag.trim()).filter(Boolean),
        duration: readMultipartField(request.body.duration),
        language: readMultipartField(request.body.language),
        uploadedBy: readMultipartField(request.body.uploadedBy),
      }),
      hasMultipartFile: Boolean(request.file),
    }
  }

  return {
    input: parseOrThrow(uploadSchema, request.body),
    hasMultipartFile: false,
  }
}

export function createApp() {
  const app = express()
  const config = getRuntimeConfig()
  const mediaStorage = createMediaStorage(config)
  const upload = createUploadMiddleware(mediaStorage.destinationDirectory)
  const { uploadsDirectory } = getStoragePaths()

  void mediaStorage.ensureReady()

  app.disable('x-powered-by')
  app.set('trust proxy', 1)
  app.use(helmet())
  app.use(cors({ origin: config.corsOrigin }))
  app.use(express.json({ limit: '2mb' }))
  app.use((request, response, next) => {
    const requestId = request.header('x-request-id')?.trim() || crypto.randomUUID()
    const traceContext = createTraceContext(request.header('traceparent') || undefined)
    const startedAt = process.hrtime.bigint()
    response.setHeader('x-request-id', requestId)
    response.setHeader('traceparent', traceContext.traceparent)
    response.setHeader('x-trace-id', traceContext.traceId)

    response.on('finish', () => {
      const elapsed = Number(process.hrtime.bigint() - startedAt) / 1_000_000
      const routePath = request.route?.path
      const normalizedRoute =
        typeof routePath === 'string'
          ? `${request.baseUrl || ''}${routePath}` || request.path
          : request.path

      recordRequestMetric({
        method: request.method,
        route: normalizedRoute,
        statusCode: response.statusCode,
        durationMs: elapsed,
      })

      logInfo('http.request', {
        requestId,
        traceId: traceContext.traceId,
        spanId: traceContext.spanId,
        method: request.method,
        path: request.originalUrl,
        statusCode: response.statusCode,
        durationMs: Math.round(elapsed * 100) / 100,
        ip: request.ip,
        userAgent: request.get('user-agent') || '',
      })
    })

    response.locals.requestId = requestId
    response.locals.traceContext = traceContext
    next()
  })
  if (mediaStorage.servesLocally) {
    app.use('/media', express.static(uploadsDirectory, { index: false }))
  } else {
    app.get(/^\/media\/(.+)/, async (request, response, next) => {
      try {
        const mediaSuffix = request.params[0]
        const mediaPath = mediaSuffix ? `/media/${mediaSuffix}` : ''

        if (!mediaPath) {
          response.status(404).json({ message: 'Media file not found.' })
          return
        }

        const media = await mediaStorage.getRemoteMedia(mediaPath)

        if (!media) {
          response.status(404).json({ message: 'Media file not found.' })
          return
        }

        if (media.contentType) {
          response.setHeader('Content-Type', media.contentType)
        }

        if (typeof media.contentLength === 'number') {
          response.setHeader('Content-Length', String(media.contentLength))
        }

        media.stream.on('error', next)
        media.stream.pipe(response)
      } catch (error) {
        next(error)
      }
    })
  }
  app.use(
    '/api',
    rateLimit({
      windowMs: 60 * 1000,
      max: 120,
      standardHeaders: true,
      legacyHeaders: false,
    }),
  )

  app.get('/health', (_request, response) => {
    response.json({ status: 'ok' })
  })

  app.get('/metrics', async (_request, response, next) => {
    try {
      const snapshot = await getProcessingSnapshot()
      response.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
      response.send(renderPrometheusMetrics(snapshot))
    } catch (error) {
      next(error)
    }
  })

  app.get('/ready', async (_request, response, next) => {
    try {
      await getAdminData()
      response.json({ status: 'ready' })
    } catch (error) {
      next(error)
    }
  })

  app.post('/api/auth/login', async (request, response, next) => {
    try {
      const credentials = parseOrThrow(loginSchema, request.body)
      const mfaEnabled = config.authMfaEnabled

      if (credentials.username !== config.authUsername || credentials.password !== config.authPassword) {
        response.status(401).json({ message: 'Invalid username or password.' })
        return
      }

      if (mfaEnabled) {
        if (!credentials.mfaCode || !verifyTotp(config.authMfaSecret, credentials.mfaCode)) {
          response.status(401).json({ message: 'Multi-factor code is required or invalid.' })
          return
        }
      }

      const user: AuthUser = { username: credentials.username, role: 'admin' }
      const sessionId = crypto.randomUUID()
      const refreshToken = makeRefreshToken(sessionId)
      const refreshExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()

      await createAuthSession({
        id: sessionId,
        username: user.username,
        role: user.role,
        refreshTokenHash: hashRefreshToken(refreshToken),
        refreshExpiresAt,
      })

      response.json(issueAuthSession(user, config.authSecret, sessionId, refreshToken))
    } catch (error) {
      next(error)
    }
  })

  app.get('/api/auth/me', requireAuth, (_request, response) => {
    const user = response.locals.authUser as AuthUser
    const sessionId = response.locals.authSessionId as string
    const session = issueAuthSession(user, config.authSecret, sessionId)
    response.json(session)
  })

  app.post('/api/auth/refresh', async (request, response, next) => {
    try {
      const { refreshToken } = parseOrThrow(refreshSchema, request.body)
      const [sessionId] = refreshToken.split('.')

      if (!sessionId) {
        response.status(401).json({ message: 'Invalid refresh token.' })
        return
      }

      const session = await getAuthSession(sessionId)

      if (
        !session ||
        session.revokedAt ||
        session.refreshTokenHash !== hashRefreshToken(refreshToken) ||
        Date.parse(session.refreshExpiresAt) < Date.now()
      ) {
        response.status(401).json({ message: 'Refresh token is invalid or expired.' })
        return
      }

      const user: AuthUser = { username: session.username, role: session.role }
      const nextRefreshToken = makeRefreshToken(sessionId)
      const refreshExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()

      await rotateAuthSession({
        sessionId,
        refreshTokenHash: hashRefreshToken(nextRefreshToken),
        refreshExpiresAt,
      })

      response.json(issueAuthSession(user, config.authSecret, sessionId, nextRefreshToken))
    } catch (error) {
      next(error)
    }
  })

  app.get('/api/home', async (request, response, next) => {
    try {
      const filters = parseOrThrow(querySchema, request.query) as CatalogFilters
      response.json(await getHomeData(filters))
    } catch (error) {
      next(error)
    }
  })

  app.get('/api/videos', async (request, response, next) => {
    try {
      const filters = parseOrThrow(querySchema, request.query) as CatalogFilters
      response.json({ videos: await listVideos(filters) })
    } catch (error) {
      next(error)
    }
  })

  app.get('/api/upload-overview', async (_request, response, next) => {
    try {
      response.json(await getUploadOverview())
    } catch (error) {
      next(error)
    }
  })

  app.get('/api/player', async (_request, response, next) => {
    try {
      const data = await getPlayerData()

      if (!data) {
        response.status(404).json({ message: 'No videos available' })
        return
      }

      response.json(data)
    } catch (error) {
      next(error)
    }
  })

  app.get('/api/player/:videoId', async (request, response, next) => {
    try {
      const data = await getPlayerData(request.params.videoId)

      if (!data) {
        response.status(404).json({ message: 'No videos available' })
        return
      }

      response.json(data)
    } catch (error) {
      next(error)
    }
  })

  app.get('/api/admin', requireAuth, async (_request, response, next) => {
    try {
      response.json(await getAdminData())
    } catch (error) {
      next(error)
    }
  })

  app.post('/api/videos', requireAuth, upload.single('file'), async (request, response, next) => {
    try {
      const { input, hasMultipartFile } = parseUploadRequest(request)
      const asset = request.file
        ? await mediaStorage.persistUpload({
            fileName: request.file.filename,
            originalName: request.file.originalname,
            mimeType: request.file.mimetype,
            sizeBytes: request.file.size,
            filePath: request.file.path,
          })
        : undefined

      if (request.is('multipart/form-data') && !hasMultipartFile) {
        throw new RequestValidationError('A video file is required when submitting multipart uploads.')
      }

      const created = await uploadVideo(input, asset)
      response.status(201).json(created)
    } catch (error) {
      next(error)
    }
  })

  app.post('/api/uploads/sessions', requireAuth, async (request, response, next) => {
    try {
      const payload = parseOrThrow(resumableSessionSchema, request.body)
      const session = await createUploadSession({
        id: crypto.randomUUID(),
        fileName: payload.fileName,
        mimeType: payload.mimeType,
        totalBytes: payload.totalBytes,
        metadata: payload.metadata,
      })

      response.status(201).json(session)
    } catch (error) {
      next(error)
    }
  })

  app.patch(
    '/api/uploads/sessions/:sessionId/chunks',
    requireAuth,
    express.raw({ type: 'application/octet-stream', limit: '64mb' }),
    async (request, response, next) => {
      try {
        const sessionId = request.params.sessionId as string
        const existing = await getUploadSession(sessionId)

        if (!existing) {
          response.status(404).json({ message: 'Upload session not found.' })
          return
        }

        if (existing.status !== 'active') {
          response.status(409).json({ message: `Upload session is ${existing.status}.` })
          return
        }

        const chunk = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0)

        if (chunk.length === 0) {
          throw new RequestValidationError('Chunk payload is required.')
        }

        const updated = await appendUploadChunk(sessionId, chunk)

        if (!updated) {
          response.status(404).json({ message: 'Upload session not found.' })
          return
        }

        if (updated.receivedBytes > updated.totalBytes) {
          await failUploadSession(sessionId)
          response.status(400).json({ message: 'Upload session exceeded declared total size.' })
          return
        }

        response.json({
          sessionId: updated.id,
          receivedBytes: updated.receivedBytes,
          totalBytes: updated.totalBytes,
          complete: updated.receivedBytes === updated.totalBytes,
        })
      } catch (error) {
        next(error)
      }
    },
  )

  app.post('/api/uploads/sessions/:sessionId/complete', requireAuth, async (request, response, next) => {
    try {
      const sessionId = request.params.sessionId as string
      const existing = await getUploadSession(sessionId)

      if (!existing) {
        response.status(404).json({ message: 'Upload session not found.' })
        return
      }

      if (existing.status !== 'active') {
        response.status(409).json({ message: `Upload session is ${existing.status}.` })
        return
      }

      if (existing.receivedBytes !== existing.totalBytes) {
        response.status(400).json({ message: 'Upload session is incomplete.' })
        return
      }

      const asset = await mediaStorage.persistUpload({
        fileName: existing.fileName,
        originalName: existing.fileName,
        mimeType: existing.mimeType,
        sizeBytes: existing.totalBytes,
        filePath: existing.tempFilePath,
      })

      const created = await uploadVideo(existing.metadata, asset)
      await completeUploadSession(sessionId)
      response.status(201).json(created)
    } catch (error) {
      next(error)
    }
  })

  app.patch('/api/videos/:videoId/status', requireAuth, async (request, response, next) => {
    try {
      const { status } = parseOrThrow(statusSchema, request.body)
      const updated = await changeVideoStatus(request.params.videoId as string, status)

      if (!updated) {
        response.status(404).json({ message: 'Video not found.' })
        return
      }

      response.json(updated)
    } catch (error) {
      next(error)
    }
  })

  app.post('/api/demo/reset', requireAuth, async (_request, response, next) => {
    try {
      const uploadedFileNames = await getStoredAssetFileNames()
      await resetDemoData()
      await mediaStorage.removeStoredFiles(uploadedFileNames)
      response.status(204).send()
    } catch (error) {
      next(error)
    }
  })

  app.post('/api/auth/logout', requireAuth, async (_request, response, next) => {
    try {
      const sessionId = response.locals.authSessionId as string
      await revokeAuthSession(sessionId)
      response.status(204).send()
    } catch (error) {
      next(error)
    }
  })

  app.post('/api/jobs/process/run', requireAuth, async (request, response, next) => {
    try {
      const limit = Number(request.body?.limit)
      const result = await processQueuedJobs(Number.isInteger(limit) && limit > 0 ? limit : 3)
      response.json(result)
    } catch (error) {
      next(error)
    }
  })

  app.get('/api/jobs', requireAuth, async (request, response, next) => {
    try {
      const limit = Number(request.query.limit)
      const jobs = await listProcessingJobs(Number.isInteger(limit) && limit > 0 ? limit : 20)
      response.json({ items: jobs })
    } catch (error) {
      next(error)
    }
  })

  app.get('/api/jobs/:jobId', requireAuth, async (request, response, next) => {
    try {
      const job = await getProcessingJob(request.params.jobId as string)

      if (!job) {
        response.status(404).json({ message: 'Processing job not found.' })
        return
      }

      response.json(job)
    } catch (error) {
      next(error)
    }
  })

  app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
    const requestId = response.locals.requestId as string | undefined

    if (error instanceof RequestValidationError) {
      logInfo('http.validation_error', {
        requestId,
        message: error.message,
      })
      response.status(400).json({ message: error.message })
      return
    }

    if (error instanceof multer.MulterError) {
      const message =
        error.code === 'LIMIT_FILE_SIZE'
          ? 'Uploaded file exceeds the 4 GB size limit.'
          : 'Invalid upload request.'

      logInfo('http.upload_error', {
        requestId,
        code: error.code,
        message,
      })
      response.status(400).json({ message })
      return
    }

    logError('http.unhandled_error', {
      requestId,
      message: error instanceof Error ? error.message : 'unknown error',
      stack: error instanceof Error ? error.stack : undefined,
    })
    response.status(500).json({ message: 'Internal server error' })
  })

  return app
}