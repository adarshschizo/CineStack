import crypto from 'node:crypto'

function base32ToBuffer(value: string) {
  const normalized = value.replace(/=+$/g, '').toUpperCase()
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = ''

  for (const char of normalized) {
    const index = alphabet.indexOf(char)
    if (index < 0) {
      continue
    }

    bits += index.toString(2).padStart(5, '0')
  }

  const bytes: number[] = []
  for (let index = 0; index + 8 <= bits.length; index += 8) {
    bytes.push(Number.parseInt(bits.slice(index, index + 8), 2))
  }

  return Buffer.from(bytes)
}

export function normalizeMfaSecret(secret: string) {
  return secret.replace(/[^A-Z2-7]/gi, '').toUpperCase()
}

export function generateTotp(secret: string, time = Date.now()) {
  const normalizedSecret = normalizeMfaSecret(secret)
  const counter = Math.floor(time / 30000)
  const counterBuffer = Buffer.alloc(8)
  counterBuffer.writeBigUInt64BE(BigInt(counter))
  const hmac = crypto.createHmac('sha1', base32ToBuffer(normalizedSecret)).update(counterBuffer).digest()
  const offset = hmac[hmac.length - 1] & 0x0f
  const code = ((hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).toString().padStart(6, '0')
  return code
}

export function verifyTotp(secret: string, code: string, time = Date.now()) {
  const normalizedCode = code.replace(/\s+/g, '')
  const offsets = [-1, 0, 1]

  return offsets.some((offset) => generateTotp(secret, time + offset * 30000) === normalizedCode)
}
