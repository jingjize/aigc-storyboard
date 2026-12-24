import type { Idea, NewIdeaForm, Shot, StyleTemplate } from '../types/storyboard'
import { createIdeaFromForm, createIdeaFromShots } from './generateStoryboard'

export type ImageProvider = 'openai' | 'wavespeed'

export interface AiPublicEndpoint {
  baseUrl: string
  model: string
  apiKeySet: boolean
  apiKeyMasked: string
  configured: boolean
}

export interface AiPublicImageEndpoint extends AiPublicEndpoint {
  provider: ImageProvider
}

export interface AiPublicConfig {
  backend: true
  llm: AiPublicEndpoint
  image: AiPublicImageEndpoint
}

export interface AiConfigDraft {
  llm: { baseUrl: string; model: string; apiKey: string }
  image: { provider: ImageProvider; baseUrl: string; model: string; apiKey: string }
}

export class AiClientError extends Error {
  readonly status?: number
  readonly fallback: boolean

  constructor(message: string, options: { status?: number; fallback?: boolean } = {}) {
    super(message)
    this.name = 'AiClientError'
    this.status = options.status
    this.fallback = Boolean(options.fallback)
  }
}

async function readError(response: Response): Promise<AiClientError> {
  try {
    const payload = (await response.json()) as { error?: string; fallback?: boolean; status?: number }
    return new AiClientError(payload.error || `请求失败（HTTP ${response.status}）`, {
      status: payload.status ?? response.status,
      fallback: Boolean(payload.fallback) || response.status === 409,
    })
  } catch {
    return new AiClientError(`请求失败（HTTP ${response.status}）`, { status: response.status })
  }
}

export async function fetchAiConfig(): Promise<AiPublicConfig | null> {
  try {
    const response = await fetch('/api/ai/config', { headers: { Accept: 'application/json' } })
    if (!response.ok) return null
    const payload = (await response.json()) as AiPublicConfig
    if (!payload?.llm || !payload?.image) return null
    return payload
  } catch {
    return null
  }
}

export async function saveAiConfig(draft: Partial<AiConfigDraft>): Promise<AiPublicConfig> {
  const body: {
    llm?: { baseUrl: string; model: string; apiKey: string }
    image?: { provider: ImageProvider; baseUrl: string; model: string; apiKey: string }
  } = {}
  if (draft.llm) {
    body.llm = {
      baseUrl: draft.llm.baseUrl,
      model: draft.llm.model,
      apiKey: draft.llm.apiKey,
    }
  }
  if (draft.image) {
    body.image = {
      provider: draft.image.provider,
      baseUrl: draft.image.baseUrl,
      model: draft.image.model,
      apiKey: draft.image.apiKey,
    }
  }
  const response = await fetch('/api/ai/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw await readError(response)
  return (await response.json()) as AiPublicConfig
}

export async function testAiConnectivity(target: 'llm' | 'image' | 'both' = 'both'): Promise<{
  ok: boolean
  results: Record<string, { ok: boolean; message: string }>
}> {
  const response = await fetch('/api/ai/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ target }),
  })
  const payload = (await response.json()) as {
    ok?: boolean
    error?: string
    results?: Record<string, { ok: boolean; message: string }>
  }
  if (!payload.results) {
    throw new AiClientError(payload.error || `连通性测试失败（HTTP ${response.status}）`, { status: response.status })
  }
  return { ok: Boolean(payload.ok), results: payload.results }
}

export async function generateIdeaWithAiFallback(
  form: NewIdeaForm,
  template?: StyleTemplate,
): Promise<{ idea: Idea; source: 'llm' | 'mock'; warning?: string }> {
  const config = await fetchAiConfig()
  if (!config?.llm.configured) {
    return { idea: createIdeaFromForm(form, template), source: 'mock' }
  }

  try {
    const response = await fetch('/api/ai/generate-storyboard', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    })
    if (!response.ok) {
      const error = await readError(response)
      if (error.fallback) {
        return {
          idea: createIdeaFromForm(form, template),
          source: 'mock',
          warning: error.message,
        }
      }
      throw error
    }
    const payload = (await response.json()) as { shots?: Shot[] }
    if (!Array.isArray(payload.shots) || payload.shots.length === 0) {
      throw new AiClientError('LLM 未返回有效分镜。')
    }
    return { idea: createIdeaFromShots(form, payload.shots, template), source: 'llm' }
  } catch (error) {
    if (error instanceof AiClientError) throw error
    return {
      idea: createIdeaFromForm(form, template),
      source: 'mock',
      warning: '无法连接本地 AI 代理，已回退到本地模拟生成。',
    }
  }
}

export interface GenerateImageReference {
  kind: 'character' | 'style'
  label?: string
  imageUrl: string
}

export async function generateShotImage(
  prompt: string,
  ids: {
    ideaId?: string
    shotId?: string
    attachReferenceImages?: boolean
    referenceImages?: GenerateImageReference[]
  } = {},
): Promise<{ imageUrl: string; sourceFormat: 'b64_json' | 'url'; warning?: string }> {
  const response = await fetch('/api/ai/generate-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt,
      ideaId: ids.ideaId,
      shotId: ids.shotId,
      attachReferenceImages: ids.attachReferenceImages,
      referenceImages: ids.referenceImages,
    }),
  })
  if (!response.ok) throw await readError(response)
  const payload = (await response.json()) as {
    imageUrl?: string
    sourceFormat?: 'b64_json' | 'url'
    warning?: string
  }
  if (!payload.imageUrl) throw new AiClientError('生图接口未返回图片。')
  return {
    imageUrl: payload.imageUrl,
    sourceFormat: payload.sourceFormat ?? 'b64_json',
    warning: typeof payload.warning === 'string' ? payload.warning : undefined,
  }
}

export async function uploadShotAsset(options: {
  ideaId: string
  shotId: string
  dataUrl: string
}): Promise<string | null> {
  try {
    const response = await fetch('/api/assets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(options),
    })
    if (!response.ok) return null
    const payload = (await response.json()) as { imageUrl?: string }
    return typeof payload.imageUrl === 'string' && payload.imageUrl.startsWith('/api/assets/') ? payload.imageUrl : null
  } catch {
    return null
  }
}
