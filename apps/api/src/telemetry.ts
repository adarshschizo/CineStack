type CounterMap = Map<string, number>

const requestCount: CounterMap = new Map()
const requestErrors: CounterMap = new Map()
const requestDurationMs: number[] = []
const jobDurationMs: number[] = []
const jobOutcomeCounts: CounterMap = new Map()

function keyFor(method: string, route: string, statusCode?: number) {
  return `${method}|${route}|${statusCode ?? ''}`
}

export function recordRequestMetric(input: {
  method: string
  route: string
  statusCode: number
  durationMs: number
}) {
  const requestKey = keyFor(input.method, input.route)
  requestCount.set(requestKey, (requestCount.get(requestKey) ?? 0) + 1)

  if (input.statusCode >= 500) {
    requestErrors.set(requestKey, (requestErrors.get(requestKey) ?? 0) + 1)
  }

  requestDurationMs.push(input.durationMs)
}

export function recordJobDuration(durationMs: number) {
  jobDurationMs.push(durationMs)
}

export function recordJobOutcome(outcome: 'processed' | 'retried' | 'failed') {
  jobOutcomeCounts.set(outcome, (jobOutcomeCounts.get(outcome) ?? 0) + 1)
}

function percentile(values: number[], p: number) {
  if (values.length === 0) {
    return 0
  }

  const sorted = [...values].sort((a, b) => a - b)
  const index = Math.min(sorted.length - 1, Math.max(0, Math.floor((p / 100) * sorted.length)))
  return sorted[index]
}

function counterToPromLines(metric: string, map: CounterMap, labelKeys: string[]) {
  const lines: string[] = []

  for (const [k, value] of map.entries()) {
    const [method, route] = k.split('|')
    const labels = [`method="${method}"`, `route="${route}"`]
    if (labelKeys.includes('statusCode')) {
      const parts = k.split('|')
      const statusCode = parts[2] || '0'
      labels.push(`statusCode="${statusCode}"`)
    }

    lines.push(`${metric}{${labels.join(',')}} ${value}`)
  }

  return lines
}

export function renderPrometheusMetrics(snapshot?: {
  queued: number
  running: number
  failed: number
  completed: number
}) {
  const lines: string[] = []

  lines.push('# HELP vlms_http_requests_total Total HTTP requests by method and route')
  lines.push('# TYPE vlms_http_requests_total counter')
  lines.push(...counterToPromLines('vlms_http_requests_total', requestCount, []))

  lines.push('# HELP vlms_http_request_errors_total Total HTTP 5xx responses by method and route')
  lines.push('# TYPE vlms_http_request_errors_total counter')
  lines.push(...counterToPromLines('vlms_http_request_errors_total', requestErrors, []))

  lines.push('# HELP vlms_http_request_duration_ms_p95 Rolling p95 request latency in milliseconds')
  lines.push('# TYPE vlms_http_request_duration_ms_p95 gauge')
  lines.push(`vlms_http_request_duration_ms_p95 ${percentile(requestDurationMs.slice(-500), 95)}`)

  lines.push('# HELP vlms_processing_job_duration_ms_p95 Rolling p95 processing job latency in milliseconds')
  lines.push('# TYPE vlms_processing_job_duration_ms_p95 gauge')
  lines.push(`vlms_processing_job_duration_ms_p95 ${percentile(jobDurationMs.slice(-200), 95)}`)

  lines.push('# HELP vlms_processing_jobs_total Job outcomes observed by worker loop')
  lines.push('# TYPE vlms_processing_jobs_total counter')
  for (const [outcome, value] of jobOutcomeCounts.entries()) {
    lines.push(`vlms_processing_jobs_total{outcome="${outcome}"} ${value}`)
  }

  lines.push('# HELP vlms_processing_queue_depth Processing queue snapshot by status')
  lines.push('# TYPE vlms_processing_queue_depth gauge')
  lines.push(`vlms_processing_queue_depth{status="queued"} ${snapshot?.queued ?? 0}`)
  lines.push(`vlms_processing_queue_depth{status="running"} ${snapshot?.running ?? 0}`)
  lines.push(`vlms_processing_queue_depth{status="failed"} ${snapshot?.failed ?? 0}`)
  lines.push(`vlms_processing_queue_depth{status="completed"} ${snapshot?.completed ?? 0}`)

  return `${lines.join('\n')}\n`
}
