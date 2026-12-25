import { AiUpstreamError } from './openaiClient'

const MAX_IMAGE_BYTES = 8 * 1024 * 1024

function detectMime(buffer: Buffer, fallback = 'image/png'): string {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg'
  if (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return 'image/png'
  }
  if (buffer.length >= 6 && buffer.subarray(0, 3).toString('ascii') === 'GIF') return 'image/gif'
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp'
  }
  return fallback
}

export function toDataUrl(buffer: Buffer, mime?: string): string {
  const type = mime && mime.startsWith('image/') ? mime : detectMime(buffer)
  return `data:${type};base64,${buffer.toString('base64')}`
}

export function decodeBase64Image(b64: string): string {
  const cleaned = b64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').replace(/\s/g, '')
  const buffer = Buffer.from(cleaned, 'base64')
  if (!buffer.length) {
    throw new AiUpstreamError('生图接口返回的 b64_json 为空。', 502, 'empty b64_json')
  }
  return toDataUrl(buffer)
}

export async function fetchImageAsDataUrl(url: string): Promise<string> {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new AiUpstreamError('生图接口返回了无效的图片 URL。', 502, 'invalid url')
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AiUpstreamError('生图接口返回的图片 URL 协议不受支持。', 502, 'unsupported protocol')
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 30000)
  try {
    const response = await fetch(parsed, { signal: controller.signal })
    if (!response.ok) {
      throw new AiUpstreamError(`拉取生图结果失败（HTTP ${response.status}）。`, response.status, response.statusText)
    }
    const mime = response.headers.get('content-type')?.split(';')[0]?.trim()
    const buffer = Buffer.from(await response.arrayBuffer())
    if (!buffer.length) {
      throw new AiUpstreamError('生图 URL 返回空内容。', 502, 'empty image')
    }
    if (buffer.length > MAX_IMAGE_BYTES) {
      throw new AiUpstreamError('生图结果过大，已拒绝写入本地。', 502, 'image too large')
    }
    return toDataUrl(buffer, mime)
  } catch (error) {
    if (error instanceof AiUpstreamError) throw error
    if (error instanceof Error && error.name === 'AbortError') {
      throw new AiUpstreamError('拉取生图结果超时。', 504, 'timeout')
    }
    const detail = error instanceof Error ? error.message : '网络错误'
    throw new AiUpstreamError(`无法拉取生图 URL：${detail}`, 502, detail)
  } finally {
    clearTimeout(timeout)
  }
}

export async function resolveGeneratedImage(payload: unknown): Promise<{ imageUrl: string; sourceFormat: 'b64_json' | 'url' }> {
  if (!payload || typeof payload !== 'object') {
    throw new AiUpstreamError('生图接口返回无法解析。', 502, 'invalid payload')
  }
  const data = (payload as { data?: unknown }).data
  const first = Array.isArray(data) ? data[0] : payload
  if (!first || typeof first !== 'object') {
    throw new AiUpstreamError('生图接口未返回图片数据。', 502, 'missing data')
  }
  const record = first as { b64_json?: unknown; url?: unknown }
  if (typeof record.b64_json === 'string' && record.b64_json.trim()) {
    return { imageUrl: decodeBase64Image(record.b64_json), sourceFormat: 'b64_json' }
  }
  if (typeof record.url === 'string' && record.url.trim()) {
    return { imageUrl: await fetchImageAsDataUrl(record.url.trim()), sourceFormat: 'url' }
  }
  throw new AiUpstreamError('生图接口既没有返回 b64_json，也没有返回 url。', 502, 'missing image fields')
}
