import { fetchImageAsDataUrl } from './imageResult'
import { AiUpstreamError } from './openaiClient'
import {
  WAVESPEED_DEFAULT_ASPECT_RATIO,
  WAVESPEED_DEFAULT_OUTPUT_FORMAT,
  WAVESPEED_DEFAULT_RESOLUTION,
  WAVESPEED_DEFAULT_SIZE,
  type AiImageEndpointConfig,
} from './types'

const TERMINAL_FAILURES = new Set(['failed', 'cancelled', 'timeout', 'deleted'])

export function joinWaveSpeedUrl(baseUrl: string, path: string): string {
  const base = baseUrl.trim().replace(/\/+$/, '')
  const suffix = path.trim().replace(/^\/+/, '')
  return suffix ? `${base}/${suffix}` : base
}

export function normalizeWaveSpeedModel(model: string): string {
  return model.trim().replace(/^\/+/, '')
}

export function stripWaveSpeedEditSuffix(model: string): string {
  return normalizeWaveSpeedModel(model).replace(/\/edit$/i, '')
}

export function usesWaveSpeedAspectRatio(model: string): boolean {
  const normalized = stripWaveSpeedEditSuffix(model).toLowerCase()
  return /(?:^|\/)bytedance\/seedream-v5(?:$|[./_-])/.test(normalized)
}

export function supportsWaveSpeedReferenceImages(model: string): boolean {
  const normalized = stripWaveSpeedEditSuffix(model).toLowerCase()
  return normalized === 'bytedance/seedream-v5.5' || normalized === 'bytedance/seedream-v5.0-pro'
}

export function resolveWaveSpeedSubmitModel(model: string, useEdit: boolean): string {
  const base = stripWaveSpeedEditSuffix(model)
  return useEdit ? `${base}/edit` : base
}

export function buildWaveSpeedSubmitBody(
  model: string,
  prompt: string,
  images?: string[],
): Record<string, string | string[]> {
  if (usesWaveSpeedAspectRatio(model)) {
    const body: Record<string, string | string[]> = {
      prompt,
      aspect_ratio: WAVESPEED_DEFAULT_ASPECT_RATIO,
      resolution: WAVESPEED_DEFAULT_RESOLUTION,
      output_format: WAVESPEED_DEFAULT_OUTPUT_FORMAT,
    }
    if (images?.length) body.images = images
    return body
  }
  return {
    prompt,
    size: WAVESPEED_DEFAULT_SIZE,
  }
}

function readPositiveInt(name: string, fallback: number): number {
  const value = Number(process.env[name])
  return Number.isFinite(value) && value > 0 ? value : fallback
}

function pollStartIntervalMs(): number {
  return readPositiveInt('WAVESPEED_POLL_INTERVAL_MS', 2000)
}

function pollTimeoutMs(): number {
  return readPositiveInt('WAVESPEED_POLL_TIMEOUT_MS', 180000)
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function readJsonSafe(response: Response): Promise<unknown> {
  const text = await response.text()
  if (!text) return null
  try {
    return JSON.parse(text) as unknown
  } catch {
    return { message: text.slice(0, 400) }
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null
}

function extractMessage(payload: unknown, fallback: string): string {
  const record = asRecord(payload)
  if (!record) return fallback
  if (typeof record.message === 'string' && record.message.trim()) return record.message.trim()
  if (typeof record.error === 'string' && record.error.trim()) return record.error.trim()
  const data = asRecord(record.data)
  if (data && typeof data.error === 'string' && data.error.trim()) return data.error.trim()
  return fallback
}

function assertWaveSpeedOk(response: Response, payload: unknown, action: string): Record<string, unknown> {
  const record = asRecord(payload) ?? {}
  const code = record.code
  if (!response.ok || (typeof code === 'number' && code !== 200)) {
    const status = response.ok && typeof code === 'number' ? code : response.status
    const detail = extractMessage(payload, response.statusText || action)
    throw new AiUpstreamError(`${action}失败（HTTP ${status}）：${detail}`, status >= 400 ? status : 502, detail)
  }
  const data = asRecord(record.data)
  if (!data) {
    throw new AiUpstreamError(`${action}失败：响应缺少 data。`, 502, 'missing data')
  }
  return data
}

async function wavespeedFetch(
  endpoint: AiImageEndpointConfig,
  url: string,
  init: { method: 'GET' | 'POST'; body?: unknown; timeoutMs?: number },
): Promise<{ response: Response; payload: unknown }> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), init.timeoutMs ?? 30000)
  try {
    const response = await fetch(url, {
      method: init.method,
      headers: {
        Authorization: `Bearer ${endpoint.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: controller.signal,
    })
    return { response, payload: await readJsonSafe(response) }
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new AiUpstreamError('WaveSpeedAI 请求超时，请稍后重试。', 504, 'timeout')
    }
    const detail = error instanceof Error ? error.message : '网络错误'
    throw new AiUpstreamError(`无法连接 WaveSpeedAI：${detail}`, 502, detail)
  } finally {
    clearTimeout(timeout)
  }
}

function isTransientStatus(status: number): boolean {
  return status === 429 || status >= 500
}

async function pollWaveSpeedResult(
  endpoint: AiImageEndpointConfig,
  resultUrl: string,
  taskId: string,
): Promise<string> {
  const deadline = Date.now() + pollTimeoutMs()
  let delay = pollStartIntervalMs()
  let transientFailures = 0

  while (Date.now() < deadline) {
    let response: Response
    let payload: unknown
    try {
      const result = await wavespeedFetch(endpoint, resultUrl, { method: 'GET', timeoutMs: 30000 })
      response = result.response
      payload = result.payload
    } catch (error) {
      transientFailures += 1
      if (transientFailures > 5 || Date.now() >= deadline) throw error
      await sleep(Math.min(10000, delay))
      delay = Math.min(10000, delay + pollStartIntervalMs())
      continue
    }

    if (!response.ok && isTransientStatus(response.status)) {
      transientFailures += 1
      if (transientFailures > 5) {
        const detail = extractMessage(payload, response.statusText)
        throw new AiUpstreamError(`WaveSpeedAI 轮询失败（HTTP ${response.status}）：${detail}`, response.status, detail)
      }
      await sleep(Math.min(10000, Math.max(delay, 500 * 2 ** (transientFailures - 1))))
      continue
    }

    const data = assertWaveSpeedOk(response, payload, 'WaveSpeedAI 查询结果')
    transientFailures = 0
    const status = typeof data.status === 'string' ? data.status : ''
    if (status === 'completed') {
      const outputs = data.outputs
      const first = Array.isArray(outputs) ? outputs[0] : undefined
      if (typeof first !== 'string' || !first.trim()) {
        throw new AiUpstreamError('WaveSpeedAI 已完成但未返回图片 URL。', 502, 'missing outputs')
      }
      return first.trim()
    }
    if (TERMINAL_FAILURES.has(status)) {
      const detail = (typeof data.error === 'string' && data.error.trim()) || status
      throw new AiUpstreamError(`WaveSpeedAI 任务失败：${detail}`, 502, detail)
    }

    await sleep(delay)
    delay = Math.min(10000, delay + pollStartIntervalMs())
  }

  throw new AiUpstreamError(`WaveSpeedAI 任务超时未完成：${taskId}`, 504, 'poll timeout')
}

export async function generateWaveSpeedImage(
  endpoint: AiImageEndpointConfig,
  prompt: string,
  images?: string[],
): Promise<string> {
  const useEdit = Boolean(images?.length) && supportsWaveSpeedReferenceImages(endpoint.model)
  const submitModel = resolveWaveSpeedSubmitModel(endpoint.model, useEdit)
  const submitUrl = joinWaveSpeedUrl(endpoint.baseUrl, submitModel)
  const { response, payload } = await wavespeedFetch(endpoint, submitUrl, {
    method: 'POST',
    timeoutMs: 60000,
    body: buildWaveSpeedSubmitBody(submitModel, prompt, useEdit ? images : undefined),
  })
  const data = assertWaveSpeedOk(response, payload, 'WaveSpeedAI 提交任务')
  const taskId = typeof data.id === 'string' ? data.id.trim() : ''
  if (!taskId) {
    throw new AiUpstreamError('WaveSpeedAI 提交成功但未返回任务 ID。', 502, 'missing task id')
  }
  const urls = asRecord(data.urls)
  const resultUrl =
    urls && typeof urls.get === 'string' && urls.get.trim()
      ? urls.get.trim()
      : joinWaveSpeedUrl(endpoint.baseUrl, `predictions/${taskId}/result`)
  const imageUrl = await pollWaveSpeedResult(endpoint, resultUrl, taskId)
  return fetchImageAsDataUrl(imageUrl)
}

export async function testWaveSpeedConnectivity(
  endpoint: AiImageEndpointConfig,
): Promise<{ ok: true; message: string }> {
  if (!endpoint.baseUrl || !endpoint.apiKey || !endpoint.model) {
    throw new AiUpstreamError('WaveSpeedAI 尚未配置完整的 Base URL、API Key 与 Model。', 400, 'incomplete config')
  }

  const probeUrl = joinWaveSpeedUrl(endpoint.baseUrl, 'predictions/connectivity-probe/result')
  const { response, payload } = await wavespeedFetch(endpoint, probeUrl, { method: 'GET', timeoutMs: 20000 })
  if (response.status === 401 || response.status === 403) {
    const detail = extractMessage(payload, '鉴权失败')
    throw new AiUpstreamError(`WaveSpeedAI 连通失败（HTTP ${response.status}）：${detail}`, response.status, detail)
  }
  if (response.status >= 500) {
    const detail = extractMessage(payload, response.statusText)
    throw new AiUpstreamError(`WaveSpeedAI 连通失败（HTTP ${response.status}）：${detail}`, response.status, detail)
  }

  return {
    ok: true,
    message: `WaveSpeedAI 配置有效，已完成非计费 GET 探测（未发起真实生图 POST）：${endpoint.model}`,
  }
}
