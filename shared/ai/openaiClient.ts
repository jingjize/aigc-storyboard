import type { AiEndpointConfig } from './types'

export class AiUpstreamError extends Error {
  readonly status: number
  readonly detail: string

  constructor(message: string, status: number, detail: string) {
    super(message)
    this.name = 'AiUpstreamError'
    this.status = status
    this.detail = detail
  }
}

export type ChatContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } }

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string | ChatContentPart[]
}

function joinUrl(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`
}

function extractErrorDetail(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== 'object') return fallback
  const record = payload as Record<string, unknown>
  if (typeof record.error === 'string' && record.error.trim()) return record.error.trim()
  if (record.error && typeof record.error === 'object') {
    const nested = record.error as Record<string, unknown>
    if (typeof nested.message === 'string' && nested.message.trim()) return nested.message.trim()
  }
  if (typeof record.message === 'string' && record.message.trim()) return record.message.trim()
  return fallback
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

export async function openaiRequest(
  endpoint: AiEndpointConfig,
  path: string,
  init: { method?: string; body?: unknown; timeoutMs?: number } = {},
): Promise<{ status: number; payload: unknown }> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), init.timeoutMs ?? 60000)
  try {
    const response = await fetch(joinUrl(endpoint.baseUrl, path), {
      method: init.method ?? 'POST',
      headers: {
        Authorization: `Bearer ${endpoint.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: controller.signal,
    })
    const payload = await readJsonSafe(response)
    if (!response.ok) {
      const detail = extractErrorDetail(payload, response.statusText || '上游服务返回错误')
      throw new AiUpstreamError(`上游请求失败（HTTP ${response.status}）：${detail}`, response.status, detail)
    }
    return { status: response.status, payload }
  } catch (error) {
    if (error instanceof AiUpstreamError) throw error
    if (error instanceof Error && error.name === 'AbortError') {
      throw new AiUpstreamError('上游请求超时，请稍后重试。', 504, 'timeout')
    }
    const detail = error instanceof Error ? error.message : '网络错误'
    throw new AiUpstreamError(`无法连接上游服务：${detail}`, 502, detail)
  } finally {
    clearTimeout(timeout)
  }
}

export interface ChatCompletionResult {
  content: string
  finishReason: string
}

export function extractChatFinishReason(payload: unknown): string {
  if (!payload || typeof payload !== 'object') return ''
  const choices = (payload as { choices?: unknown }).choices
  if (!Array.isArray(choices) || choices.length === 0) return ''
  const reason = (choices[0] as { finish_reason?: unknown }).finish_reason
  return typeof reason === 'string' ? reason : ''
}

export function extractChatContent(payload: unknown): string {
  if (!payload || typeof payload !== 'object') {
    throw new AiUpstreamError('LLM 返回内容为空或无法解析。', 502, 'empty')
  }
  const choices = (payload as { choices?: unknown }).choices
  if (!Array.isArray(choices) || choices.length === 0) {
    throw new AiUpstreamError('LLM 返回缺少 choices。', 502, 'missing choices')
  }
  const message = (choices[0] as { message?: { content?: unknown } }).message
  const content = message?.content
  if (typeof content === 'string' && content.trim()) return content
  if (Array.isArray(content)) {
    const text = content
      .map((part) => {
        if (typeof part === 'string') return part
        if (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string') {
          return (part as { text: string }).text
        }
        return ''
      })
      .join('')
      .trim()
    if (text) return text
  }
  throw new AiUpstreamError('LLM 返回缺少可解析的文本内容。', 502, 'missing content')
}

function isJsonModeUnsupported(error: unknown): boolean {
  if (!(error instanceof AiUpstreamError) || error.status !== 400) return false
  const text = `${error.message} ${error.detail}`.toLowerCase()
  return /response_format|json_object|json mode|unknown field|unsupported/.test(text) || error.status === 400
}

export async function createChatCompletionDetailed(
  endpoint: AiEndpointConfig,
  messages: ChatMessage[],
  options: { temperature?: number; maxTokens?: number; timeoutMs?: number; jsonMode?: boolean } = {},
): Promise<ChatCompletionResult> {
  const body: Record<string, unknown> = {
    model: endpoint.model,
    messages,
    temperature: options.temperature ?? 0.7,
    max_tokens: options.maxTokens ?? 4096,
  }
  if (options.jsonMode) body.response_format = { type: 'json_object' }

  try {
    const { payload } = await openaiRequest(endpoint, '/chat/completions', {
      timeoutMs: options.timeoutMs ?? 90000,
      body,
    })
    return { content: extractChatContent(payload), finishReason: extractChatFinishReason(payload) }
  } catch (error) {
    if (options.jsonMode && isJsonModeUnsupported(error)) {
      const { payload } = await openaiRequest(endpoint, '/chat/completions', {
        timeoutMs: options.timeoutMs ?? 90000,
        body: {
          model: endpoint.model,
          messages,
          temperature: options.temperature ?? 0.7,
          max_tokens: options.maxTokens ?? 4096,
        },
      })
      return { content: extractChatContent(payload), finishReason: extractChatFinishReason(payload) }
    }
    throw error
  }
}

export async function createChatCompletion(
  endpoint: AiEndpointConfig,
  messages: ChatMessage[],
  options: { temperature?: number; maxTokens?: number; timeoutMs?: number; jsonMode?: boolean } = {},
): Promise<string> {
  const result = await createChatCompletionDetailed(endpoint, messages, options)
  return result.content
}

export async function createImageGeneration(
  endpoint: AiEndpointConfig,
  prompt: string,
): Promise<unknown> {
  const attempts: Record<string, unknown>[] = imagePayloadAttempts(endpoint.model, prompt)
  let lastError: AiUpstreamError | null = null

  for (const body of attempts) {
    try {
      const { payload } = await openaiRequest(endpoint, '/images/generations', {
        timeoutMs: 120000,
        body,
      })
      return payload
    } catch (error) {
      if (error instanceof AiUpstreamError && error.status === 400) {
        lastError = error
        continue
      }
      throw error
    }
  }

  throw lastError ?? new AiUpstreamError('生图请求失败。', 502, 'image generation failed')
}

function imagePayloadAttempts(model: string, prompt: string): Record<string, unknown>[] {
  const lower = model.toLowerCase()
  if (lower.includes('gpt-image')) {
    return [
      { model, prompt, n: 1, size: '1536x1024' },
      { model, prompt, n: 1, size: '1024x1024' },
    ]
  }
  if (lower.includes('dall-e-3') || lower.includes('dall-e-2')) {
    return [
      { model, prompt, n: 1, size: lower.includes('dall-e-3') ? '1792x1024' : '1024x1024', response_format: 'b64_json' },
      { model, prompt, n: 1, size: '1024x1024', response_format: 'url' },
    ]
  }
  return [
    { model, prompt, n: 1, size: '1024x576', response_format: 'b64_json' },
    { model, prompt, image_size: '1024x576' },
    { model, prompt, n: 1, size: '1024x1024' },
  ]
}

export async function testEndpointConnectivity(
  endpoint: AiEndpointConfig,
  kind: 'llm' | 'image',
): Promise<{ ok: true; message: string }> {
  if (kind === 'llm') {
    await createChatCompletion(
      endpoint,
      [
        { role: 'system', content: '只回复 ok' },
        { role: 'user', content: 'ping' },
      ],
      { temperature: 0, maxTokens: 8, timeoutMs: 30000 },
    )
    return { ok: true, message: `LLM 连通成功：${endpoint.model}` }
  }

  try {
    await openaiRequest(endpoint, '/models', { method: 'GET', timeoutMs: 20000 })
    return { ok: true, message: `生图服务连通成功：${endpoint.model}` }
  } catch (error) {
    if (error instanceof AiUpstreamError && (error.status === 404 || error.status === 405)) {
      try {
        await openaiRequest(endpoint, '/images/generations', {
          timeoutMs: 20000,
          body: { model: endpoint.model },
        })
      } catch (inner) {
        if (inner instanceof AiUpstreamError && inner.status === 400) {
          return { ok: true, message: `生图服务连通成功：${endpoint.model}` }
        }
        throw inner
      }
      return { ok: true, message: `生图服务连通成功：${endpoint.model}` }
    }
    throw error
  }
}
