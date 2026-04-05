import { createReadStream } from 'node:fs'
import { mkdir, rename, rm } from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import type { RuntimeConfig } from './config.js'
import { getStoragePaths } from './store.js'
import type { StoredAsset } from './types.js'

export type UploadTempFile = {
  fileName: string
  originalName: string
  mimeType: string
  sizeBytes: number
  filePath: string
}

type RemoteMedia = {
  stream: Readable
  contentType?: string
  contentLength?: number
}

export type MediaStorage = {
  destinationDirectory: string
  servesLocally: boolean
  ensureReady: () => Promise<void>
  persistUpload: (file: UploadTempFile) => Promise<StoredAsset>
  removeStoredFiles: (fileNames: string[]) => Promise<void>
  getRemoteMedia: (mediaPath: string) => Promise<RemoteMedia | null>
  persistProcessedFile: (input: { localPath: string; mediaPath: string; mimeType: string }) => Promise<void>
}

function assertS3Config(config: RuntimeConfig) {
  if (!config.mediaS3Bucket) {
    throw new Error('Missing VLMS_MEDIA_S3_BUCKET for S3 media storage mode.')
  }
}

function createLocalStorage(): MediaStorage {
  const { uploadsDirectory } = getStoragePaths()

  return {
    destinationDirectory: uploadsDirectory,
    servesLocally: true,
    ensureReady: async () => {
      await mkdir(uploadsDirectory, { recursive: true })
    },
    persistUpload: async (file) => {
      const expectedPath = path.join(uploadsDirectory, file.fileName)

      if (file.filePath !== expectedPath) {
        await mkdir(uploadsDirectory, { recursive: true })
        await rename(file.filePath, expectedPath)
      }

      return {
        fileName: file.fileName,
        originalName: file.originalName,
        mimeType: file.mimeType,
        sizeBytes: file.sizeBytes,
        streamPath: `/media/${file.fileName}`,
      }
    },
    removeStoredFiles: async (fileNames) => {
      await Promise.all(
        fileNames.map((fileName) => rm(path.join(uploadsDirectory, fileName), { force: true })),
      )
    },
    getRemoteMedia: async () => null,
    persistProcessedFile: async () => {
      // Local mode serves generated files directly from uploadsDirectory.
    },
  }
}

function createS3Storage(config: RuntimeConfig): MediaStorage {
  assertS3Config(config)
  const { dataDirectory } = getStoragePaths()
  const destinationDirectory = path.join(dataDirectory, 'upload-tmp')

  const client = new S3Client({
    region: config.mediaS3Region,
    endpoint: config.mediaS3Endpoint,
    forcePathStyle: config.mediaS3ForcePathStyle,
    credentials:
      config.mediaS3AccessKeyId && config.mediaS3SecretAccessKey
        ? {
            accessKeyId: config.mediaS3AccessKeyId,
            secretAccessKey: config.mediaS3SecretAccessKey,
          }
        : undefined,
  })

  function toObjectKeyFromMediaPath(mediaPath: string) {
    const relative = mediaPath.replace(/^\/media\//, '').replace(/^\/+/, '')
    if (relative.startsWith('processed/')) {
      return relative
    }

    return `uploads/${relative}`
  }

  return {
    destinationDirectory,
    servesLocally: false,
    ensureReady: async () => {
      await mkdir(destinationDirectory, { recursive: true })
    },
    persistUpload: async (file) => {
      try {
        await client.send(
          new PutObjectCommand({
            Bucket: config.mediaS3Bucket,
            Key: toObjectKeyFromMediaPath(`/media/${file.fileName}`),
            Body: createReadStream(file.filePath),
            ContentType: file.mimeType,
          }),
        )
      } finally {
        await rm(file.filePath, { force: true })
      }

      return {
        fileName: file.fileName,
        originalName: file.originalName,
        mimeType: file.mimeType,
        sizeBytes: file.sizeBytes,
        streamPath: `/media/${file.fileName}`,
      }
    },
    removeStoredFiles: async (fileNames) => {
      const uniqueNames = Array.from(new Set(fileNames.filter(Boolean)))

      if (uniqueNames.length === 0) {
        return
      }

      await client.send(
        new DeleteObjectsCommand({
          Bucket: config.mediaS3Bucket,
          Delete: {
            Objects: uniqueNames.map((fileName) => ({ Key: toObjectKeyFromMediaPath(`/media/${fileName}`) })),
            Quiet: true,
          },
        }),
      )
    },
    getRemoteMedia: async (mediaPath) => {
      try {
        const response = await client.send(
          new GetObjectCommand({
            Bucket: config.mediaS3Bucket,
            Key: toObjectKeyFromMediaPath(mediaPath),
          }),
        )

        if (!(response.Body instanceof Readable)) {
          return null
        }

        return {
          stream: response.Body,
          contentType: response.ContentType,
          contentLength: response.ContentLength,
        }
      } catch (error) {
        if (error instanceof NoSuchKey) {
          return null
        }

        throw error
      }
    },
    persistProcessedFile: async ({ localPath, mediaPath, mimeType }) => {
      await client.send(
        new PutObjectCommand({
          Bucket: config.mediaS3Bucket,
          Key: toObjectKeyFromMediaPath(mediaPath),
          Body: createReadStream(localPath),
          ContentType: mimeType,
        }),
      )
    },
  }
}

export function createMediaStorage(config: RuntimeConfig): MediaStorage {
  if (config.mediaStorageDriver === 's3') {
    return createS3Storage(config)
  }

  return createLocalStorage()
}
