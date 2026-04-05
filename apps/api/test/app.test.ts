import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { generateTotp } from '../src/mfa.js'
import { clearStateCache } from '../src/store.js'

describe('VLMS API', () => {
  let dataDirectory: string

  beforeEach(async () => {
    dataDirectory = await mkdtemp(path.join(os.tmpdir(), 'vlms-api-test-'))
    process.env.VLMS_DATA_DIR = dataDirectory
    process.env.VLMS_ADMIN_USERNAME = 'admin'
    process.env.VLMS_ADMIN_PASSWORD = 'vlms-admin'
    process.env.VLMS_AUTH_SECRET = 'test-secret'
    process.env.VLMS_PROCESSING_SIMULATE = 'true'
    process.env.VLMS_AUTH_MFA_ENABLED = 'true'
    process.env.VLMS_AUTH_MFA_SECRET = 'JBSWY3DPEHPK3PXP'
    clearStateCache()
  })

  afterEach(async () => {
    clearStateCache()
    delete process.env.VLMS_DATA_DIR
    delete process.env.VLMS_ADMIN_USERNAME
    delete process.env.VLMS_ADMIN_PASSWORD
    delete process.env.VLMS_AUTH_SECRET
    delete process.env.VLMS_PROCESSING_SIMULATE
    delete process.env.VLMS_AUTH_MFA_ENABLED
    delete process.env.VLMS_AUTH_MFA_SECRET
    await rm(dataDirectory, { recursive: true, force: true })
  })

  async function login(app: ReturnType<typeof createApp>) {
    const mfaCode = generateTotp(process.env.VLMS_AUTH_MFA_SECRET || process.env.VLMS_AUTH_SECRET || 'vlms-dev-mfa-secret')
    const response = await request(app).post('/api/auth/login').send({
        username: 'admin',
      password: 'vlms-admin',
      mfaCode,
    })

    expect(response.status).toBe(200)
      return response.body as { token: string; refreshToken?: string }
  }

  it('returns home data', async () => {
    const response = await request(createApp()).get('/api/home')

    expect(response.status).toBe(200)
    expect(response.body.metrics).toHaveLength(3)
    expect(response.body.library.length).toBeGreaterThan(0)
    expect(response.body.pageInfo.page).toBe(1)
  })

  it('returns recent admin activity', async () => {
    const app = createApp()
    const token = (await login(app)).token
    const response = await request(app).get('/api/admin').set('Authorization', `Bearer ${token}`)

    expect(response.status).toBe(200)
    expect(response.body.recentActivity.length).toBeGreaterThan(0)
    expect(response.body.recentActivity[0]).toHaveProperty('message')
  })

  it('requires authentication for admin mutations', async () => {
    const app = createApp()

    const unauthenticated = await request(app).post('/api/demo/reset')
    expect(unauthenticated.status).toBe(401)

    const token = (await login(app)).token

    const authenticated = await request(app)
      .post('/api/demo/reset')
      .set('Authorization', `Bearer ${token}`)

    expect(authenticated.status).toBe(204)
  })

  it('filters and paginates the catalog', async () => {
    const response = await request(createApp()).get('/api/home').query({
      status: 'ready',
      sortBy: 'title',
      page: '1',
      pageSize: '2',
    })

    expect(response.status).toBe(200)
    expect(response.body.library).toHaveLength(2)
    expect(response.body.library.every((video: { status: string }) => video.status === 'ready')).toBe(true)
    expect(response.body.pageInfo).toMatchObject({
      page: 1,
      pageSize: 2,
      totalItems: 3,
      totalPages: 2,
    })
  })

  it('rejects invalid upload payloads', async () => {
    const app = createApp()
    const token = (await login(app)).token
    const response = await request(app).post('/api/videos').set('Authorization', `Bearer ${token}`).send({ title: '' })

    expect(response.status).toBe(400)
    expect(response.body.message).toMatch(/required|String/i)
  })

  it('creates a video and updates its status', async () => {
    const app = createApp()
    const token = (await login(app)).token
    const createResponse = await request(app).post('/api/videos').send({
      title: 'API Test Video',
      description: 'Created by automated tests',
      category: 'QA',
      visibility: 'Private review',
      tags: ['qa', 'test'],
      duration: '05 min',
      language: 'English',
      uploadedBy: 'Test Runner',
    }).set('Authorization', `Bearer ${token}`)

    expect(createResponse.status).toBe(201)
    expect(createResponse.body.status).toBe('review')

    const statusResponse = await request(app)
      .patch(`/api/videos/${createResponse.body.id}/status`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'ready' })

    expect(statusResponse.status).toBe(200)
    expect(statusResponse.body.status).toBe('ready')
  })

  it('accepts multipart uploads and returns a stream path', async () => {
    const app = createApp()
    const token = (await login(app)).token
    const response = await request(app)
      .post('/api/videos')
      .set('Authorization', `Bearer ${token}`)
      .field('title', 'Multipart Video')
      .field('description', 'Uploaded with multipart form data')
      .field('category', 'QA')
      .field('visibility', 'Private review')
      .field('tags', 'qa')
      .field('tags', 'multipart')
      .field('duration', '02 min')
      .field('language', 'English')
      .field('uploadedBy', 'Test Runner')
      .attach('file', Buffer.from('fake video bytes'), {
        filename: 'sample.mp4',
        contentType: 'video/mp4',
      })

    expect(response.status).toBe(201)
    expect(response.body.asset).toMatchObject({
      originalName: 'sample.mp4',
      mimeType: 'video/mp4',
    })
    expect(response.body.asset.streamPath).toMatch(/^\/media\//)
  })

  it('supports resumable upload sessions', async () => {
    const app = createApp()
    const token = (await login(app)).token
    const totalBytes = Buffer.byteLength('chunk-1chunk-2')

    const createSession = await request(app)
      .post('/api/uploads/sessions')
      .set('Authorization', `Bearer ${token}`)
      .send({
        fileName: 'resumable.mp4',
        mimeType: 'video/mp4',
        totalBytes,
        metadata: {
          title: 'Resumable Upload',
          description: 'Uploaded in chunks',
          category: 'QA',
          visibility: 'Private review',
          tags: ['qa', 'chunked'],
          duration: '03 min',
          language: 'English',
          uploadedBy: 'Chunk Tester',
        },
      })

    expect(createSession.status).toBe(201)

    const sessionId = createSession.body.id as string

    const firstChunk = await request(app)
      .patch(`/api/uploads/sessions/${sessionId}/chunks`)
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from('chunk-1'))

    expect(firstChunk.status).toBe(200)
    expect(firstChunk.body.complete).toBe(false)

    const secondChunk = await request(app)
      .patch(`/api/uploads/sessions/${sessionId}/chunks`)
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from('chunk-2'))

    expect(secondChunk.status).toBe(200)
    expect(secondChunk.body.complete).toBe(true)

    const complete = await request(app)
      .post(`/api/uploads/sessions/${sessionId}/complete`)
      .set('Authorization', `Bearer ${token}`)

    expect(complete.status).toBe(201)
    expect(complete.body.asset.streamPath).toMatch(/^\/media\//)
    expect(complete.body.status).toBe('processing')
  })

  it('exposes processing job contract with stages, artifacts, and ffmpeg tasks', async () => {
    const app = createApp()
    const token = (await login(app)).token

    const upload = await request(app)
      .post('/api/videos')
      .set('Authorization', `Bearer ${token}`)
      .field('title', 'Pipeline Contract Video')
      .field('description', 'Validates processing metadata contract')
      .field('category', 'QA')
      .field('visibility', 'Private review')
      .field('tags', 'qa')
      .field('duration', '02 min')
      .field('language', 'English')
      .field('uploadedBy', 'Pipeline Tester')
      .attach('file', Buffer.from('contract video bytes'), {
        filename: 'contract.mp4',
        contentType: 'video/mp4',
      })

    expect(upload.status).toBe(201)
    expect(upload.body.status).toBe('processing')

    const beforeRun = await request(app).get('/api/jobs?limit=5').set('Authorization', `Bearer ${token}`)
    expect(beforeRun.status).toBe(200)
    expect(Array.isArray(beforeRun.body.items)).toBe(true)
    expect(beforeRun.body.items.length).toBeGreaterThan(0)
    expect(beforeRun.body.items[0].taskModel.ffmpegTasks.length).toBeGreaterThanOrEqual(3)

    const jobId = beforeRun.body.items[0].id as string
    expect(beforeRun.body.items[0].stage).toBe('queued')
    expect(beforeRun.body.items[0].progress).toBe(0)

    const run = await request(app)
      .post('/api/jobs/process/run')
      .set('Authorization', `Bearer ${token}`)
      .send({ limit: 2 })

    expect(run.status).toBe(200)
    expect(run.body.processed).toBeGreaterThan(0)

    const detail = await request(app).get(`/api/jobs/${jobId}`).set('Authorization', `Bearer ${token}`)
    expect(detail.status).toBe(200)
    expect(detail.body.status).toBe('completed')
    expect(detail.body.stage).toBe('completed')
    expect(detail.body.progress).toBe(100)
    expect(Array.isArray(detail.body.taskModel.ffmpegTasks)).toBe(true)
    expect(detail.body.taskModel.ffmpegTasks.length).toBeGreaterThanOrEqual(2)
    expect(Array.isArray(detail.body.artifacts)).toBe(true)
    expect(detail.body.artifacts.some((item: { kind: string }) => item.kind === 'hls-variant-manifest')).toBe(true)
    expect(detail.body.artifacts.every((item: { status: string }) => item.status === 'ready')).toBe(true)
  })

  it('resets the demo catalog', async () => {
    const app = createApp()
    const token = (await login(app)).token

    await request(app).post('/api/videos').set('Authorization', `Bearer ${token}`).send({
      title: 'Reset Me',
      description: 'Temporary video',
      category: 'QA',
      visibility: 'Private review',
      tags: ['qa'],
      duration: '01 min',
      language: 'English',
      uploadedBy: 'Test Runner',
    })

    const resetResponse = await request(app).post('/api/demo/reset').set('Authorization', `Bearer ${token}`)
    const homeResponse = await request(app).get('/api/home')

    expect(resetResponse.status).toBe(204)
    expect(homeResponse.body.metrics[0].value).toBe('6')
  })

  it('rotates refresh tokens and revokes session on logout', async () => {
    const app = createApp()
    const session = await login(app)
    const token = session.token
    const refreshToken = session.refreshToken as string

    expect(refreshToken.length).toBeGreaterThan(30)

    const refreshResponse = await request(app).post('/api/auth/refresh').send({ refreshToken })
    expect(refreshResponse.status).toBe(200)
    expect(refreshResponse.body.token).toBeTypeOf('string')
    expect(refreshResponse.body.refreshToken).toBeTypeOf('string')
    expect(refreshResponse.body.refreshToken).not.toBe(refreshToken)

    const logoutResponse = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${refreshResponse.body.token as string}`)

    expect(logoutResponse.status).toBe(204)

    const postLogoutSession = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${refreshResponse.body.token as string}`)
    expect(postLogoutSession.status).toBe(401)

    const postLogoutRefresh = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: refreshResponse.body.refreshToken })
    expect(postLogoutRefresh.status).toBe(401)
  })

  it('rejects login without a valid MFA code when MFA is enabled', async () => {
    const app = createApp()

    const response = await request(app).post('/api/auth/login').send({
      username: 'admin',
      password: 'vlms-admin',
    })

    expect(response.status).toBe(401)
    expect(response.body.message).toMatch(/multi-factor/i)
  })

  it('exposes queue depth metrics', async () => {
    const app = createApp()
    const token = (await login(app)).token

    await request(app).post('/api/videos').set('Authorization', `Bearer ${token}`).send({
      title: 'Queue Metric Video',
      description: 'Queue depth metric check',
      category: 'QA',
      visibility: 'Private review',
      tags: ['qa'],
      duration: '01 min',
      language: 'English',
      uploadedBy: 'Test Runner',
    })

    const metricsResponse = await request(app).get('/metrics')
    expect(metricsResponse.status).toBe(200)
    expect(metricsResponse.text).toContain('vlms_processing_queue_depth{status="queued"}')
  })
})