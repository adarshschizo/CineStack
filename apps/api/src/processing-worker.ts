import { createWriteStream } from 'node:fs'
import { access, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { pipeline } from 'node:stream/promises'
import type { RuntimeConfig } from './config.js'
import type { MediaStorage } from './media-storage.js'
import { getStoragePaths } from './store.js'
import type { ProcessingArtifactRecord, ProcessingJobRecord } from './types.js'

type WorkerInput = {
  job: ProcessingJobRecord
  config: RuntimeConfig
  mediaStorage: MediaStorage
}

type WorkerResult = {
  thumbnailReady: boolean
  hlsReady: boolean
  artifacts: ProcessingArtifactRecord[]
}

function runFfmpegTask(ffmpegPath: string, args: string[]) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(ffmpegPath, args, {
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true,
    })

    let stderr = ''

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString()
      if (stderr.length > 8000) {
        stderr = stderr.slice(-8000)
      }
    })

    child.on('error', (error) => {
      reject(new Error(`ffmpeg process failed to start: ${error.message}`))
    })

    child.on('close', (code) => {
      if (code === 0) {
        resolve()
        return
      }

      reject(new Error(`ffmpeg exited with code ${code}. ${stderr.trim()}`.trim()))
    })
  })
}

async function fileExists(filePath: string) {
  try {
    await access(filePath)
    return true
  } catch {
    return false
  }
}

function updateArtifacts(
  artifacts: ProcessingArtifactRecord[],
  updates: Partial<Record<ProcessingArtifactRecord['kind'], ProcessingArtifactRecord['status']>>,
) {
  return artifacts.map((artifact) => {
    const status = updates[artifact.kind]
    return status ? { ...artifact, status } : artifact
  })
}

async function simulateOutputs(job: ProcessingJobRecord) {
  await mkdir(job.taskModel.hlsDirectory, { recursive: true })
  await writeFile(job.taskModel.thumbnailPath, Buffer.from('simulated-thumbnail'))
  for (const renditionName of ['720p', '480p']) {
    const renditionDirectory = path.join(job.taskModel.hlsDirectory, renditionName)
    await mkdir(renditionDirectory, { recursive: true })
    await writeFile(path.join(renditionDirectory, 'index.m3u8'), '#EXTM3U\n#EXT-X-VERSION:3\n')
    await writeFile(path.join(renditionDirectory, 'segment_000.ts'), Buffer.from('simulated-segment'))
  }

  await writeFile(
    path.join(job.taskModel.hlsDirectory, 'master.m3u8'),
    '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-STREAM-INF:BANDWIDTH=3200000,RESOLUTION=1280x720\n720p/index.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=1700000,RESOLUTION=854x480\n480p/index.m3u8\n',
  )
}

async function resolveLocalSource(job: ProcessingJobRecord, mediaStorage: MediaStorage) {
  const declaredSource = job.taskModel.sourcePath

  if (!declaredSource.startsWith('/media/')) {
    const absoluteExists = await fileExists(declaredSource)
    if (!absoluteExists) {
      throw new Error(`Processing source not found at ${declaredSource}`)
    }

    return declaredSource
  }

  const { uploadsDirectory } = getStoragePaths()
  const localCandidate = path.join(uploadsDirectory, declaredSource.replace(/^\/media\//, ''))
  const localCandidateExists = await fileExists(localCandidate)

  if (localCandidateExists) {
    return localCandidate
  }

  if (mediaStorage.servesLocally) {
    throw new Error(`Processing source not found at ${localCandidate}`)
  }

  const remote = await mediaStorage.getRemoteMedia(declaredSource)

  if (!remote) {
    throw new Error(`Remote media source not found at ${declaredSource}`)
  }

  await mkdir(job.taskModel.workingDirectory, { recursive: true })
  const ext = path.extname(localCandidate) || '.bin'
  const materializedPath = path.join(job.taskModel.workingDirectory, `source${ext}`)
  await pipeline(remote.stream, createWriteStream(materializedPath))

  return materializedPath
}

async function persistRemoteArtifacts(job: ProcessingJobRecord, mediaStorage: MediaStorage) {
  if (mediaStorage.servesLocally) {
    return
  }

  await mediaStorage.persistProcessedFile({
    localPath: job.taskModel.thumbnailPath,
    mediaPath: `/media/processed/${job.videoId}/thumbnail.jpg`,
    mimeType: 'image/jpeg',
  })

  await mediaStorage.persistProcessedFile({
    localPath: path.join(job.taskModel.hlsDirectory, 'master.m3u8'),
    mediaPath: `/media/processed/${job.videoId}/hls/master.m3u8`,
    mimeType: 'application/vnd.apple.mpegurl',
  })

  const renditionDirectories = await readdir(job.taskModel.hlsDirectory)

  for (const renditionName of renditionDirectories) {
    const renditionDirectory = path.join(job.taskModel.hlsDirectory, renditionName)
    const renditionStats = await access(renditionDirectory).then(() => true).catch(() => false)

    if (!renditionStats) {
      continue
    }

    const renditionFiles = await readdir(renditionDirectory)

    for (const fileName of renditionFiles) {
      const localPath = path.join(renditionDirectory, fileName)
      const mediaPath = `/media/processed/${job.videoId}/hls/${renditionName}/${fileName}`

      await mediaStorage.persistProcessedFile({
        localPath,
        mediaPath,
        mimeType: fileName.endsWith('.m3u8') ? 'application/vnd.apple.mpegurl' : 'video/mp2t',
      })
    }
  }
}

export async function executeProcessingJob({ job, config, mediaStorage }: WorkerInput): Promise<WorkerResult> {
  await mkdir(job.taskModel.workingDirectory, { recursive: true })

  const localSourcePath = await resolveLocalSource(job, mediaStorage)

  const sourceExists = await fileExists(localSourcePath)
  if (!sourceExists) {
    throw new Error(`Processing source not found at ${localSourcePath}`)
  }

  if (config.processingSimulate) {
    await simulateOutputs(job)
  } else {
    for (const task of job.taskModel.ffmpegTasks) {
      const resolvedArgs = task.args.map((arg) => (arg === job.taskModel.sourcePath ? localSourcePath : arg))
      await runFfmpegTask(config.ffmpegPath, resolvedArgs)
      const outputExists = await fileExists(task.outputPath)
      if (!outputExists) {
        throw new Error(`Expected ffmpeg output missing: ${task.outputPath}`)
      }
    }

    const masterManifest = path.join(job.taskModel.hlsDirectory, 'master.m3u8')
    const masterManifestContent = [
      '#EXTM3U',
      '#EXT-X-VERSION:3',
      '#EXT-X-INDEPENDENT-SEGMENTS',
      '#EXT-X-STREAM-INF:BANDWIDTH=3200000,RESOLUTION=1280x720',
      '720p/index.m3u8',
      '#EXT-X-STREAM-INF:BANDWIDTH=1700000,RESOLUTION=854x480',
      '480p/index.m3u8',
      '',
    ].join('\n')

    await writeFile(masterManifest, masterManifestContent)
    const exists = await fileExists(masterManifest)
    if (!exists) {
      throw new Error(`Expected master manifest missing: ${masterManifest}`)
    }
  }

  await persistRemoteArtifacts(job, mediaStorage)

  const thumbnailReady = await fileExists(job.taskModel.thumbnailPath)
  const hlsReady = await fileExists(path.join(job.taskModel.hlsDirectory, 'master.m3u8'))
  const renditionReady = await Promise.all([
    fileExists(path.join(job.taskModel.hlsDirectory, '720p', 'index.m3u8')),
    fileExists(path.join(job.taskModel.hlsDirectory, '480p', 'index.m3u8')),
  ])

  let artifacts = updateArtifacts(job.artifacts, {
    thumbnail: thumbnailReady ? 'ready' : 'failed',
  })

  artifacts = updateArtifacts(artifacts, {
    'hls-manifest': hlsReady ? 'ready' : 'failed',
    'hls-variant-manifest': renditionReady.every(Boolean) ? 'ready' : 'failed',
    'hls-segment': hlsReady ? 'ready' : 'failed',
  })

  return {
    thumbnailReady,
    hlsReady,
    artifacts,
  }
}
