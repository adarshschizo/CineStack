import { createApp } from './app.js'
import { getRuntimeConfig } from './config.js'
import { processQueuedJobs } from './service.js'

const { host, port } = getRuntimeConfig()
const app = createApp()

function log(level: 'info' | 'error', event: string, details: Record<string, unknown> = {}) {
  const payload = {
    level,
    event,
    timestamp: new Date().toISOString(),
    ...details,
  }

  if (level === 'error') {
    console.error(JSON.stringify(payload))
    return
  }

  console.log(JSON.stringify(payload))
}

const server = app.listen(port, host, () => {
  log('info', 'server.started', { host, port })
})

const processingInterval = setInterval(() => {
  void processQueuedJobs(2)
    .then((result) => {
      if (result.claimed > 0) {
        log('info', 'jobs.processed', result)
      }
    })
    .catch((error) => {
      log('error', 'jobs.processing_failed', {
        message: error instanceof Error ? error.message : 'Unknown processing loop error',
      })
    })
}, 8000)

function shutdown(signal: string) {
  log('info', 'server.shutdown_requested', { signal })
  clearInterval(processingInterval)
  server.close((error) => {
    if (error) {
      log('error', 'server.shutdown_failed', {
        message: error.message,
        stack: error.stack,
      })
      process.exit(1)
    }

    log('info', 'server.stopped', { signal })
    process.exit(0)
  })
}

process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))