import type { Idea, NewIdeaForm, Shot, StoryboardPlan, StyleTemplate } from '../types/storyboard'
import { characterCastLabels } from '../../shared/ai/characterCast'
import { buildLocalSynopsis } from '../../shared/ai/completeSynopsis'
import { buildLocalStoryboardPlan } from '../../shared/ai/planStoryboard'
import { applyLocalShotRefine, summarizeShot } from '../../shared/ai/refineShot'
import { applyLocalStoryboardRefine } from '../../shared/ai/refineStoryboard'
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

export async function completeSynopsisWithFallback(
  form: Pick<NewIdeaForm, 'title' | 'tags' | 'visualStyle' | 'concept' | 'characterNotes' | 'characterRefs' | 'sceneRef'>,
): Promise<{ title: string; synopsis: string; source: 'llm' | 'mock'; mode: 'vision' | 'text' | 'mock'; warning?: string }> {
  const local = () => buildLocalSynopsis(form)
  try {
    const response = await fetch('/api/ai/complete-synopsis', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    })
    if (!response.ok) {
      const error = await readError(response)
      throw error
    }
    const payload = (await response.json()) as {
      title?: string
      synopsis?: string
      source?: 'llm' | 'mock'
      mode?: 'vision' | 'text' | 'mock'
      warning?: string
    }
    if (!payload.synopsis?.trim()) throw new AiClientError('梗概补全未返回有效内容。')
    return {
      title: payload.title?.trim() || form.title || local().title,
      synopsis: payload.synopsis.trim(),
      source: payload.source === 'llm' ? 'llm' : 'mock',
      mode: payload.mode === 'vision' || payload.mode === 'text' ? payload.mode : 'mock',
      warning: typeof payload.warning === 'string' ? payload.warning : undefined,
    }
  } catch (error) {
    if (error instanceof AiClientError && error.status && error.status < 500 && error.status !== 404) throw error
    const fallback = local()
    return {
      ...fallback,
      source: 'mock',
      mode: 'mock',
      warning: error instanceof Error ? error.message : '无法连接本地 AI 代理，已回退到本地模拟补全。',
    }
  }
}

export async function planStoryboardWithFallback(
  form: Pick<
    NewIdeaForm,
    | 'title'
    | 'tags'
    | 'visualStyle'
    | 'targetDurationSec'
    | 'concept'
    | 'shotCount'
    | 'characterNotes'
    | 'styleNotes'
    | 'characterRefs'
    | 'sceneRef'
  >,
): Promise<{ plan: StoryboardPlan; source: 'llm' | 'mock'; warning?: string }> {
  const local = () =>
    buildLocalStoryboardPlan({
      concept: form.concept || form.title || '',
      title: form.title,
      tags: form.tags,
      visualStyle: form.visualStyle,
      targetDurationSec: form.targetDurationSec,
      shotCount: form.shotCount,
      characterNotes: form.characterNotes,
      characterLabels: characterCastLabels(form.characterRefs),
      styleNotes: form.styleNotes,
      sceneLabel: form.sceneRef?.imageUrl ? form.sceneRef.label?.trim() || '场景' : undefined,
    })

  try {
    const response = await fetch('/api/ai/plan-storyboard', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    })
    if (!response.ok) {
      const error = await readError(response)
      throw error
    }
    const payload = (await response.json()) as { plan?: StoryboardPlan; source?: 'llm' | 'mock' }
    if (!payload.plan?.shots?.length) throw new AiClientError('分镜规划未返回有效建议。')
    return { plan: payload.plan, source: payload.source === 'llm' ? 'llm' : 'mock' }
  } catch (error) {
    if (error instanceof AiClientError && error.status && error.status < 500 && error.status !== 404) throw error
    return {
      plan: local(),
      source: 'mock',
      warning: error instanceof Error ? error.message : '无法连接本地 AI 代理，已回退到本地模拟规划。',
    }
  }
}

export async function refineShotWithFallback(input: {
  idea: {
    title: string
    visualStyle: string
    characterLabels?: string[]
    styleLabel?: string
    sceneLabel?: string
    characterRefCount?: number
    styleRefEnabled?: boolean
    sceneRefEnabled?: boolean
    prevShotRefEnabled?: boolean
    prevShotSummary?: string
    nextShotSummary?: string
  }
  shot: Shot
  prevShot?: Shot
  nextShot?: Shot
  instruction: string
  scope?: 'all' | 'video' | 'image'
}): Promise<{ shot: Shot; source: 'llm' | 'mock'; warning?: string }> {
  const local = () =>
    applyLocalShotRefine({
      idea: {
        ...input.idea,
        prevShotSummary: input.idea.prevShotSummary || summarizeShot(input.prevShot),
        nextShotSummary: input.idea.nextShotSummary || summarizeShot(input.nextShot),
      },
      shot: input.shot,
      instruction: input.instruction,
      scope: input.scope,
    })

  try {
    const response = await fetch('/api/ai/refine-shot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
    if (!response.ok) {
      const error = await readError(response)
      throw error
    }
    const payload = (await response.json()) as { shot?: Shot; source?: 'llm' | 'mock' }
    if (!payload.shot) throw new AiClientError('单镜头修改未返回有效结果。')
    return {
      shot: {
        ...input.shot,
        ...payload.shot,
        id: input.shot.id,
        order: input.shot.order,
        imageUrl: input.shot.imageUrl,
        imageSource: input.shot.imageSource,
        imageLabel: input.shot.imageLabel,
        usePrevShotRef: input.shot.usePrevShotRef,
      },
      source: payload.source === 'llm' ? 'llm' : 'mock',
    }
  } catch (error) {
    if (error instanceof AiClientError && error.status && error.status < 500 && error.status !== 404) throw error
    return {
      shot: local(),
      source: 'mock',
      warning: error instanceof Error ? error.message : '无法连接本地 AI 代理，已回退到本地模拟完善。',
    }
  }
}

export async function refineStoryboardWithFallback(input: {
  idea: {
    title: string
    visualStyle: string
    characterLabels?: string[]
    styleLabel?: string
    sceneLabel?: string
    characterRefCount?: number
    styleRefEnabled?: boolean
    sceneRefEnabled?: boolean
    prevShotRefEnabled?: boolean
  }
  shots: Shot[]
  instruction: string
  scope?: 'all' | 'video' | 'image'
}): Promise<{ shots: Shot[]; visualStyle?: string; source: 'llm' | 'mock'; warning?: string }> {
  const local = () => applyLocalStoryboardRefine(input)
  const restorePreview = (shots: Shot[]) =>
    shots.map((shot, index) => {
      const current = input.shots[index]
      if (!current) return shot
      return {
        ...current,
        ...shot,
        id: current.id,
        order: current.order,
        imageUrl: current.imageUrl,
        imageSource: current.imageSource,
        imageLabel: current.imageLabel,
        usePrevShotRef: current.usePrevShotRef,
      }
    })

  try {
    const response = await fetch('/api/ai/refine-storyboard', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
    if (!response.ok) {
      const error = await readError(response)
      throw error
    }
    const payload = (await response.json()) as { shots?: Shot[]; visualStyle?: string; source?: 'llm' | 'mock' }
    if (!Array.isArray(payload.shots) || payload.shots.length !== input.shots.length) {
      throw new AiClientError('全片修改未返回与当前镜头数量一致的结果。')
    }
    return {
      shots: restorePreview(payload.shots),
      visualStyle: payload.visualStyle,
      source: payload.source === 'llm' ? 'llm' : 'mock',
    }
  } catch (error) {
    if (error instanceof AiClientError && error.status && error.status < 500 && error.status !== 404) throw error
    const fallback = local()
    return {
      shots: restorePreview(fallback.shots),
      visualStyle: fallback.visualStyle,
      source: 'mock',
      warning: error instanceof Error ? error.message : '无法连接本地 AI 代理，已回退到本地模拟全片修改。',
    }
  }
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
  kind: 'character' | 'scene' | 'style' | 'prev-shot'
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
