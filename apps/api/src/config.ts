export type RuntimeConfig = {
  host: string
  port: number
  corsOrigin: string | true
  authUsername: string
  authPassword: string
  authSecret: string
  authMfaEnabled: boolean
  authMfaSecret: string
  mediaStorageDriver: 'local' | 's3'
  mediaS3Bucket: string
  mediaS3Region: string
  mediaS3Endpoint?: string
  mediaS3AccessKeyId?: string
  mediaS3SecretAccessKey?: string
  mediaS3ForcePathStyle: boolean
  ffmpegPath: string
  processingMaxAttempts: number
  processingSimulate: boolean
}

function parsePort(value: string | undefined, fallback: number) {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

function parseBoolean(value: string | undefined, fallback: boolean) {
  if (typeof value !== 'string') {
    return fallback
  }

  const normalized = value.trim().toLowerCase()

  if (normalized === '1' || normalized === 'true' || normalized === 'yes') {
    return true
  }

  if (normalized === '0' || normalized === 'false' || normalized === 'no') {
    return false
  }

  return fallback
}

export function getRuntimeConfig(): RuntimeConfig {
  const corsOrigin = process.env.CORS_ORIGIN?.trim()
  const mediaStorageDriver = process.env.VLMS_MEDIA_STORAGE_DRIVER?.trim().toLowerCase() === 's3' ? 's3' : 'local'

  return {
    host: process.env.HOST?.trim() || '0.0.0.0',
    port: parsePort(process.env.PORT, 4000),
    corsOrigin: corsOrigin && corsOrigin !== '*' ? corsOrigin : true,
    authUsername: process.env.VLMS_ADMIN_USERNAME?.trim() || 'admin',
    authPassword: process.env.VLMS_ADMIN_PASSWORD?.trim() || 'vlms-admin',
    authSecret: process.env.VLMS_AUTH_SECRET?.trim() || 'vlms-dev-secret',
    mediaStorageDriver,
    mediaS3Bucket: process.env.VLMS_MEDIA_S3_BUCKET?.trim() || '',
    mediaS3Region: process.env.VLMS_MEDIA_S3_REGION?.trim() || 'us-east-1',
    mediaS3Endpoint: process.env.VLMS_MEDIA_S3_ENDPOINT?.trim() || undefined,
    mediaS3AccessKeyId: process.env.VLMS_MEDIA_S3_ACCESS_KEY_ID?.trim() || undefined,
    mediaS3SecretAccessKey: process.env.VLMS_MEDIA_S3_SECRET_ACCESS_KEY?.trim() || undefined,
    mediaS3ForcePathStyle: parseBoolean(process.env.VLMS_MEDIA_S3_FORCE_PATH_STYLE, true),
    ffmpegPath: process.env.VLMS_FFMPEG_PATH?.trim() || 'ffmpeg',
    processingMaxAttempts: parsePort(process.env.VLMS_PROCESSING_MAX_ATTEMPTS, 3),
    processingSimulate: parseBoolean(process.env.VLMS_PROCESSING_SIMULATE, false),
    authMfaEnabled: parseBoolean(process.env.VLMS_AUTH_MFA_ENABLED, false),
    authMfaSecret: process.env.VLMS_AUTH_MFA_SECRET?.trim() || process.env.VLMS_AUTH_SECRET?.trim() || 'vlms-dev-mfa-secret',
  }
}