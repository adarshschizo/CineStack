import crypto from 'node:crypto'

export type TraceContext = {
  traceId: string
  spanId: string
  traceparent: string
}

function randomHex(bytes: number) {
  return crypto.randomBytes(bytes).toString('hex')
}

function normalizeTraceId(value: string) {
  const stripped = value.replace(/[^a-f0-9]/gi, '').toLowerCase()
  if (stripped.length === 32) {
    return stripped
  }

  return randomHex(16)
}

export function createTraceContext(traceparentHeader?: string): TraceContext {
  const parts = traceparentHeader?.split('-') ?? []
  const incomingTraceId = parts[1]
  const traceId = normalizeTraceId(typeof incomingTraceId === 'string' ? incomingTraceId : randomHex(16))
  const spanId = randomHex(8)

  return {
    traceId,
    spanId,
    traceparent: `00-${traceId}-${spanId}-01`,
  }
}

export function createChildTraceContext(parent: TraceContext): TraceContext {
  return {
    traceId: parent.traceId,
    spanId: randomHex(8),
    traceparent: `00-${parent.traceId}-${randomHex(8)}-01`,
  }
}
