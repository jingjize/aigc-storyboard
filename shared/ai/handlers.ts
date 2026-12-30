import type { IncomingMessage, ServerResponse } from 'node:http'
import { findTemplate } from './templateLookup'
import { readSharedStore } from '../sharedStore'
import type { IdeaTag, NewIdeaForm, Shot, StoryboardPlan } from '../../src/types/storyboard'
import { isEndpointConfigured, readAiPublicConfig, readAiRuntimeConfig, writeAiRuntimeConfig } from './configStore'
import { readBody, sendJson } from './http'
import { imageUrlToWaveSpeedInput, persistImageDataUrl } from '../assets'
import { resolveGeneratedImage } from './imageResult'
import { AiUpstreamError, createImageGeneration, testEndpointConnectivity } from './openaiClient'
import { requestParsedModelJson } from './llmJson'
import { userRequestedBgm } from './audioCanon'
import { parseStoryboardContent, StoryboardParseError } from './parseStoryboard'
import { characterCastLabels, characterCastNotes, normalizeCharacterCast } from './characterCast'
import {
  buildCompleteSynopsisMessages,
  buildLocalSynopsis,
  normalizeSynopsisSceneRef,
  parseCompleteSynopsis,
  synopsisImageUrls,
} from './completeSynopsis'
import { buildPlanStoryboardMessages, buildLocalStoryboardPlan, parseStoryboardPlan } from './planStoryboard'
import { applyLocalShotRefine, buildRefineShotMessages, normalizeRefineScope, parseRefinedShot, summarizeShot } from './refineShot'
import { applyLocalStoryboardRefine, buildRefineStoryboardMessages, parseRefinedStoryboard } from './refineStoryboard'
import { buildStoryboardMessages } from './storyboardPrompt'
import { MAX_REFERENCE_IMAGES, type AiConfigUpdate, type AiProviderKind } from './types'
import {
  generateWaveSpeedImage,
  supportsWaveSpeedReferenceImages,
  testWaveSpeedConnectivity,
} from './wavespeedClient'

const UNSUPPORTED_REFERENCE_WARNING =
  '当前模型不支持参考图输入，切换 WaveSpeedAI · Seedream 5.5 可自动带入参考图。'

interface GenerateImageReference {
  kind?: string
  label?: string
  imageUrl?: string
}

type GenerateRefKind = 'character' | 'scene' | 'style' | 'prev-shot'

function normalizeGenerateReferences(
  value: unknown,
): Array<{ kind: GenerateRefKind; label: string; imageUrl: string }> {
  if (!Array.isArray(value)) return []
  const refs: Array<{ kind: GenerateRefKind; label: string; imageUrl: string }> = []
  const seen = new Set<string>()
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const raw = item as GenerateImageReference
    const imageUrl = typeof raw.imageUrl === 'string' ? raw.imageUrl.trim() : ''
    if (!imageUrl || seen.has(imageUrl)) continue
    const kind: GenerateRefKind =
      raw.kind === 'style' || raw.kind === 'scene' || raw.kind === 'prev-shot' ? raw.kind : 'character'
    const label =
      typeof raw.label === 'string' && raw.label.trim()
        ? raw.label.trim()
        : kind === 'style'
          ? '画面风格'
          : kind === 'scene'
            ? '场景'
            : kind === 'prev-shot'
              ? '上一镜'
              : '角色'
    seen.add(imageUrl)
    refs.push({ kind, label, imageUrl })
    if (refs.length >= MAX_REFERENCE_IMAGES) break
  }
  return refs
}

function appendReferenceNotes(
  prompt: string,
  refs: Array<{ kind: GenerateRefKind; label: string }>,
): string {
  const characters = refs.filter((item) => item.kind === 'character').map((item) => item.label)
  const scenes = refs.filter((item) => item.kind === 'scene').map((item) => item.label)
  const styles = refs.filter((item) => item.kind === 'style').map((item) => item.label)
  const hasPrevShot = refs.some((item) => item.kind === 'prev-shot')
  const notes: string[] = []
  if (characters.length) notes.push(`人物外观严格参考人物参考图（${characters.join('、')}）`)
  if (scenes.length) {
    notes.push('场景严格参考场景参考图中的空间布局与光影，遵循场景参考图的空间结构、陈设与光线氛围')
  }
  if (styles.length) notes.push(`画面风格与色调严格参考画风参考图（${styles.join('、')}）`)
  if (hasPrevShot) notes.push('画面延续上一镜的人物穿搭、场景陈设与光线连续性')
  if (!notes.length) return prompt
  const missing = notes.filter((note) => !prompt.includes(note))
  if (!missing.length) return prompt
  return `${prompt}\n${missing.join('，')}。请保持角色外形、场景结构与画面风格一致，输出 16:9 分镜画面。`
}

const IDEA_TAGS: IdeaTag[] = ['短视频', 'ACG', 'MV']

function asErrorPayload(error: unknown): { status: number; body: { error: string; code?: string; status?: number } } {
  if (error instanceof AiUpstreamError) {
    return { status: error.status >= 400 ? error.status : 502, body: { error: error.message, status: error.status } }
  }
  if (error instanceof StoryboardParseError) {
    return { status: 502, body: { error: error.message, code: 'PARSE_ERROR' } }
  }
  const message = error instanceof Error ? error.message : 'AI 服务处理失败'
  return { status: 500, body: { error: message } }
}

async function parseJsonBody(req: IncomingMessage): Promise<unknown> {
  const raw = await readBody(req)
  if (!raw.trim()) return {}
  return JSON.parse(raw) as unknown
}

export async function handleAiConfig(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method === 'GET') {
    sendJson(res, 200, readAiPublicConfig())
    return
  }
  if (req.method === 'PUT') {
    try {
      const parsed = (await parseJsonBody(req)) as AiConfigUpdate
      sendJson(res, 200, writeAiRuntimeConfig(parsed ?? {}))
    } catch {
      sendJson(res, 400, { error: '无法解析或保存模型配置。' })
    }
    return
  }
  sendJson(res, 405, { error: 'Method Not Allowed' })
}

export async function handleAiTest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method Not Allowed' })
    return
  }
  try {
    const body = (await parseJsonBody(req)) as { target?: AiProviderKind | 'both' }
    const runtime = readAiRuntimeConfig()
    const target = body.target ?? 'both'
    const results: Record<string, { ok: boolean; message: string }> = {}

    const run = async (kind: AiProviderKind) => {
      const endpoint = runtime[kind]
      if (!isEndpointConfigured(endpoint)) {
        results[kind] = { ok: false, message: `${kind === 'llm' ? 'LLM' : '生图'} 尚未配置完整的 Base URL、API Key 与 Model。` }
        return
      }
      try {
        const tested =
          kind === 'image' && runtime.image.provider === 'wavespeed'
            ? await testWaveSpeedConnectivity(runtime.image)
            : await testEndpointConnectivity(endpoint, kind)
        results[kind] = { ok: true, message: tested.message }
      } catch (error) {
        const payload = asErrorPayload(error)
        results[kind] = { ok: false, message: payload.body.error }
      }
    }

    if (target === 'llm' || target === 'both') await run('llm')
    if (target === 'image' || target === 'both') await run('image')
    const ok = Object.values(results).every((item) => item.ok)
    sendJson(res, ok ? 200 : 502, { ok, results })
  } catch (error) {
    const payload = asErrorPayload(error)
    sendJson(res, payload.status, payload.body)
  }
}

function asPlan(value: unknown): StoryboardPlan | undefined {
  if (!value || typeof value !== 'object') return undefined
  const record = value as Partial<StoryboardPlan>
  if (!Array.isArray(record.shots) || record.shots.length === 0) return undefined
  return {
    title: typeof record.title === 'string' ? record.title : '',
    visualStyle: typeof record.visualStyle === 'string' ? record.visualStyle : '',
    shotCount: typeof record.shotCount === 'number' ? record.shotCount : record.shots.length,
    targetDurationSec: typeof record.targetDurationSec === 'number' ? record.targetDurationSec : 30,
    pacing: typeof record.pacing === 'string' ? record.pacing : '',
    shots: record.shots.map((shot, index) => ({
      index: typeof shot?.index === 'number' ? shot.index : index + 1,
      stage: typeof shot?.stage === 'string' ? shot.stage : '铺垫',
      durationSec: typeof shot?.durationSec === 'number' ? shot.durationSec : 5,
      visual: typeof shot?.visual === 'string' ? shot.visual : '',
      dialogue:
        typeof shot?.dialogue === 'string' && shot.dialogue.trim()
          ? shot.dialogue
          : typeof shot?.dialogueIntent === 'string'
            ? shot.dialogueIntent
            : '无台词，仅环境音',
      dialogueIntent:
        typeof shot?.dialogueIntent === 'string' && shot.dialogueIntent.trim()
          ? shot.dialogueIntent
          : typeof shot?.dialogue === 'string' && shot.dialogue.trim()
            ? shot.dialogue
            : '无台词，仅环境音',
    })),
  }
}

function asShot(value: unknown): Shot | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Partial<Shot>
  if (typeof record.id !== 'string' || !record.id.trim()) return null
  return {
    id: record.id,
    order: typeof record.order === 'number' ? record.order : 0,
    scale: (record.scale as Shot['scale']) || '中景',
    cameraMove: (record.cameraMove as Shot['cameraMove']) || '固定',
    durationSec: typeof record.durationSec === 'number' && record.durationSec > 0 ? record.durationSec : 5,
    sceneDescription: typeof record.sceneDescription === 'string' ? record.sceneDescription : '',
    imagePrompt: typeof record.imagePrompt === 'string' ? record.imagePrompt : '',
    videoPrompt: typeof record.videoPrompt === 'string' ? record.videoPrompt : '',
    imagePromptEn: typeof record.imagePromptEn === 'string' ? record.imagePromptEn : undefined,
    videoPromptEn: typeof record.videoPromptEn === 'string' ? record.videoPromptEn : undefined,
    subtitle: typeof record.subtitle === 'string' ? record.subtitle : '',
    audio: typeof record.audio === 'string' ? record.audio : undefined,
    beats: Array.isArray(record.beats) ? record.beats : undefined,
    imageUrl: typeof record.imageUrl === 'string' ? record.imageUrl : undefined,
    imageSource: record.imageSource,
    imageLabel: typeof record.imageLabel === 'string' ? record.imageLabel : undefined,
    usePrevShotRef: typeof record.usePrevShotRef === 'boolean' ? record.usePrevShotRef : undefined,
  }
}

function isVisionUnsupported(error: unknown): boolean {
  if (!(error instanceof AiUpstreamError)) return false
  if (error.status === 400 || error.status === 422) return true
  const text = `${error.message} ${error.detail}`.toLowerCase()
  return /image_url|vision|multimodal|does not support.*image|unsupported.*image|invalid.*image/.test(text)
}

export async function handleCompleteSynopsis(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method Not Allowed' })
    return
  }

  try {
    const body = (await parseJsonBody(req)) as {
      concept?: string
      title?: string
      visualStyle?: string
      tags?: string[]
      characterNotes?: string
      characterRefs?: unknown
      sceneRef?: unknown
    }
    const input = {
      concept: typeof body.concept === 'string' ? body.concept : '',
      title: typeof body.title === 'string' ? body.title : '',
      visualStyle: typeof body.visualStyle === 'string' ? body.visualStyle : undefined,
      tags: Array.isArray(body.tags) ? body.tags.filter((tag): tag is string => typeof tag === 'string') : undefined,
      characterNotes: typeof body.characterNotes === 'string' ? body.characterNotes : undefined,
      characterRefs: normalizeCharacterCast(body.characterRefs),
      sceneRef: normalizeSynopsisSceneRef(body.sceneRef),
    }
    if (
      !input.concept.trim() &&
      !input.characterRefs.length &&
      !input.characterNotes?.trim() &&
      !input.sceneRef?.imageUrl &&
      !input.sceneRef?.label
    ) {
      sendJson(res, 400, { error: '补全梗概需要提供灵感、角色名、人物参考图或场景参考图。' })
      return
    }

    const runtime = readAiRuntimeConfig()
    if (!isEndpointConfigured(runtime.llm)) {
      sendJson(res, 200, { source: 'mock', mode: 'mock', ...buildLocalSynopsis(input) })
      return
    }

    const imageUrls = synopsisImageUrls(input)
    const imageDataUrls: string[] = []
    for (const imageUrl of imageUrls) {
      try {
        imageDataUrls.push(imageUrlToWaveSpeedInput(imageUrl))
      } catch {
        /* skip unreadable refs and continue with remaining images or text */
      }
    }

    if (imageDataUrls.length) {
      try {
        const parsed = await requestParsedModelJson(
          runtime.llm,
          buildCompleteSynopsisMessages(input, imageDataUrls),
          (content) => parseCompleteSynopsis(content, input),
          { maxTokens: 2048 },
        )
        sendJson(res, 200, { source: 'llm', mode: 'vision', ...parsed })
        return
      } catch (error) {
        if (!isVisionUnsupported(error)) throw error
      }
    }

    const parsed = await requestParsedModelJson(
      runtime.llm,
      buildCompleteSynopsisMessages(input),
      (content) => parseCompleteSynopsis(content, input),
      { maxTokens: 2048 },
    )
    sendJson(res, 200, {
      source: 'llm',
      mode: 'text',
      warning: imageDataUrls.length ? '当前模型不支持视觉输入，已改用角色与场景设定文本模式补全梗概。' : undefined,
      ...parsed,
    })
  } catch (error) {
    const payload = asErrorPayload(error)
    sendJson(res, payload.status, payload.body)
  }
}

export async function handlePlanStoryboard(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method Not Allowed' })
    return
  }

  try {
    const body = (await parseJsonBody(req)) as Partial<NewIdeaForm> & {
      ideaPrompt?: string
      characterRefs?: unknown
      sceneRef?: unknown
    }
    const concept = (typeof body.concept === 'string' ? body.concept : typeof body.ideaPrompt === 'string' ? body.ideaPrompt : '').trim()
    if (!concept) {
      sendJson(res, 400, { error: '分镜规划需要提供创意想法或故事梗概。' })
      return
    }
    const tags = Array.isArray(body.tags)
      ? body.tags.filter((tag): tag is IdeaTag => IDEA_TAGS.includes(tag as IdeaTag))
      : (['短视频'] as IdeaTag[])
    const characterRefs = normalizeCharacterCast(body.characterRefs)
    const sceneRef = normalizeSynopsisSceneRef(body.sceneRef)
    const input = {
      concept,
      title: typeof body.title === 'string' ? body.title : undefined,
      tags: tags.length ? tags : (['短视频'] as IdeaTag[]),
      visualStyle: typeof body.visualStyle === 'string' ? body.visualStyle : undefined,
      targetDurationSec: typeof body.targetDurationSec === 'number' ? body.targetDurationSec : undefined,
      shotCount: typeof body.shotCount === 'number' ? body.shotCount : undefined,
      characterNotes: characterCastNotes(characterRefs, typeof body.characterNotes === 'string' ? body.characterNotes : undefined) || undefined,
      characterLabels: characterCastLabels(characterRefs),
      styleNotes: typeof body.styleNotes === 'string' ? body.styleNotes : undefined,
      sceneLabel: sceneRef?.imageUrl ? sceneRef.label?.trim() || '场景' : sceneRef?.label,
    }
    const runtime = readAiRuntimeConfig()
    if (!isEndpointConfigured(runtime.llm)) {
      sendJson(res, 200, { source: 'mock', plan: buildLocalStoryboardPlan(input) })
      return
    }
    const plan = await requestParsedModelJson(
      runtime.llm,
      buildPlanStoryboardMessages(input),
      (content) => parseStoryboardPlan(content, input),
      { maxTokens: 4096 },
    )
    sendJson(res, 200, { source: 'llm', plan })
  } catch (error) {
    const payload = asErrorPayload(error)
    sendJson(res, payload.status, payload.body)
  }
}

export async function handleGenerateStoryboard(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method Not Allowed' })
    return
  }

  const runtime = readAiRuntimeConfig()
  if (!isEndpointConfigured(runtime.llm)) {
    sendJson(res, 409, {
      error: '尚未配置 LLM API Key，已准备回退到本地模拟生成。',
      code: 'NOT_CONFIGURED',
      fallback: true,
    })
    return
  }

  try {
    const body = (await parseJsonBody(req)) as Partial<NewIdeaForm> & { ideaPrompt?: string }
    const plan = asPlan(body.plan)
    const concept = (typeof body.concept === 'string' ? body.concept : typeof body.ideaPrompt === 'string' ? body.ideaPrompt : '').trim()
    const title =
      (typeof body.title === 'string' ? body.title.trim() : '') ||
      plan?.title?.trim() ||
      concept.slice(0, 18)
    if (!title) {
      sendJson(res, 400, { error: '生成分镜需要提供点子标题或创意想法。' })
      return
    }
    const tags = Array.isArray(body.tags)
      ? body.tags.filter((tag): tag is IdeaTag => IDEA_TAGS.includes(tag as IdeaTag))
      : (['短视频'] as IdeaTag[])
    const visualStyle = typeof body.visualStyle === 'string' && body.visualStyle.trim() ? body.visualStyle.trim() : '电影感写实'
    const shotCount =
      typeof body.shotCount === 'number' && body.shotCount > 0
        ? Math.max(1, Math.min(12, Math.round(body.shotCount)))
        : plan?.shotCount
    const targetDurationSec =
      typeof body.targetDurationSec === 'number' && body.targetDurationSec > 0
        ? Math.max(1, Math.round(body.targetDurationSec))
        : plan?.targetDurationSec || 30
    const store = readSharedStore()
    const template = findTemplate(typeof body.templateId === 'string' ? body.templateId : undefined, store.customTemplates)

    const bodyRefs = body as Partial<NewIdeaForm> & {
      characterRefs?: unknown
      styleRef?: { label?: string } | null
      sceneRef?: { label?: string; imageUrl?: string } | null
    }
    const characterRefs = normalizeCharacterCast(bodyRefs.characterRefs)
    const characterLabels = characterCastLabels(characterRefs)
    const characterNotes = characterCastNotes(
      characterRefs,
      typeof body.characterNotes === 'string' ? body.characterNotes : undefined,
    )
    const sceneLabel =
      bodyRefs.sceneRef && typeof bodyRefs.sceneRef === 'object' && typeof bodyRefs.sceneRef.imageUrl === 'string' && bodyRefs.sceneRef.imageUrl.trim()
        ? bodyRefs.sceneRef.label?.trim() || '场景'
        : undefined
    const styleRefEnabled = Boolean(
      bodyRefs.styleRef && typeof bodyRefs.styleRef === 'object' && typeof (bodyRefs.styleRef as { imageUrl?: string }).imageUrl === 'string' && (bodyRefs.styleRef as { imageUrl?: string }).imageUrl?.trim(),
    )
    const characterRefCount = characterRefs.filter((item) => item.imageUrl?.trim()).length
    const shots = await requestParsedModelJson(
      runtime.llm,
      buildStoryboardMessages({
        title,
        tags: tags.length ? tags : ['短视频'],
        visualStyle,
        targetDurationSec,
        concept: concept || title,
        shotCount,
        characterNotes: characterNotes || undefined,
        styleNotes: typeof body.styleNotes === 'string' ? body.styleNotes : undefined,
        plan,
        template,
        characterLabels,
        styleLabel: typeof bodyRefs.styleRef?.label === 'string' ? bodyRefs.styleRef.label : undefined,
        sceneLabel,
        characterRefCount,
        styleRefEnabled,
        sceneRefEnabled: sceneLabel !== undefined,
      }),
      (content) =>
        parseStoryboardContent(content, {
          targetDurationSec,
          visualStyle,
          template,
          shotCount,
          plan,
          references: {
            characterLabels,
            styleLabel: typeof bodyRefs.styleRef?.label === 'string' ? bodyRefs.styleRef.label : undefined,
            sceneLabel,
            characterRefCount,
            styleRefEnabled,
            sceneRefEnabled: sceneLabel !== undefined,
            visualStyle,
            allowBgm: userRequestedBgm(
              [concept, title, body.characterNotes, body.styleNotes].filter((item) => typeof item === 'string').join('\n'),
            ),
          },
        }),
      { maxTokens: Math.min(16384, 4096 + Math.max(1, shotCount || plan?.shotCount || 5) * 1400), timeoutMs: 120000 },
    )
    sendJson(res, 200, { source: 'llm', shots })
  } catch (error) {
    const payload = asErrorPayload(error)
    sendJson(res, payload.status, payload.body)
  }
}

export async function handleRefineShot(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method Not Allowed' })
    return
  }

  try {
    const body = (await parseJsonBody(req)) as {
      instruction?: string
      scope?: unknown
      shot?: unknown
      idea?: {
        title?: string
        visualStyle?: string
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
      prevShot?: Shot
      nextShot?: Shot
    }
    const instruction = typeof body.instruction === 'string' ? body.instruction.trim() : ''
    const shot = asShot(body.shot)
    if (!instruction) {
      sendJson(res, 400, { error: '修改本镜需要提供修改指令。' })
      return
    }
    if (!shot) {
      sendJson(res, 400, { error: '修改本镜需要提供当前镜头数据。' })
      return
    }
    const idea = {
      title: typeof body.idea?.title === 'string' && body.idea.title.trim() ? body.idea.title.trim() : '未命名点子',
      visualStyle: typeof body.idea?.visualStyle === 'string' && body.idea.visualStyle.trim() ? body.idea.visualStyle.trim() : '电影感写实',
      characterLabels: Array.isArray(body.idea?.characterLabels)
        ? body.idea.characterLabels.filter((item): item is string => typeof item === 'string' && Boolean(item.trim()))
        : [],
      styleLabel: typeof body.idea?.styleLabel === 'string' ? body.idea.styleLabel : undefined,
      sceneLabel: typeof body.idea?.sceneLabel === 'string' ? body.idea.sceneLabel : undefined,
      characterRefCount: typeof body.idea?.characterRefCount === 'number' ? body.idea.characterRefCount : undefined,
      styleRefEnabled: typeof body.idea?.styleRefEnabled === 'boolean' ? body.idea.styleRefEnabled : undefined,
      sceneRefEnabled: typeof body.idea?.sceneRefEnabled === 'boolean' ? body.idea.sceneRefEnabled : undefined,
      prevShotRefEnabled: typeof body.idea?.prevShotRefEnabled === 'boolean' ? body.idea.prevShotRefEnabled : undefined,
      prevShotSummary: typeof body.idea?.prevShotSummary === 'string' ? body.idea.prevShotSummary : summarizeShot(body.prevShot),
      nextShotSummary: typeof body.idea?.nextShotSummary === 'string' ? body.idea.nextShotSummary : summarizeShot(body.nextShot),
    }
    const input = { idea, shot, instruction, scope: normalizeRefineScope(body.scope) }
    const runtime = readAiRuntimeConfig()
    if (!isEndpointConfigured(runtime.llm)) {
      sendJson(res, 200, { source: 'mock', shot: applyLocalShotRefine(input) })
      return
    }
    const refined = await requestParsedModelJson(
      runtime.llm,
      buildRefineShotMessages(input),
      (content) => parseRefinedShot(content, shot, idea, instruction, input.scope),
      { maxTokens: 6144 },
    )
    sendJson(res, 200, { source: 'llm', shot: refined })
  } catch (error) {
    const payload = asErrorPayload(error)
    sendJson(res, payload.status, payload.body)
  }
}

export async function handleRefineStoryboard(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method Not Allowed' })
    return
  }

  try {
    const body = (await parseJsonBody(req)) as {
      instruction?: string
      scope?: unknown
      shots?: unknown
      idea?: {
        title?: string
        visualStyle?: string
        characterLabels?: string[]
        styleLabel?: string
        sceneLabel?: string
        characterRefCount?: number
        styleRefEnabled?: boolean
        sceneRefEnabled?: boolean
        prevShotRefEnabled?: boolean
      }
    }
    const instruction = typeof body.instruction === 'string' ? body.instruction.trim() : ''
    const shots = Array.isArray(body.shots) ? body.shots.map((item) => asShot(item)).filter((item): item is Shot => Boolean(item)) : []
    if (!instruction) {
      sendJson(res, 400, { error: '统一修改全片需要提供修改指令。' })
      return
    }
    if (!shots.length) {
      sendJson(res, 400, { error: '统一修改全片需要提供当前全部镜头。' })
      return
    }
    const idea = {
      title: typeof body.idea?.title === 'string' && body.idea.title.trim() ? body.idea.title.trim() : '未命名点子',
      visualStyle: typeof body.idea?.visualStyle === 'string' && body.idea.visualStyle.trim() ? body.idea.visualStyle.trim() : '电影感写实',
      characterLabels: Array.isArray(body.idea?.characterLabels)
        ? body.idea.characterLabels.filter((item): item is string => typeof item === 'string' && Boolean(item.trim()))
        : [],
      styleLabel: typeof body.idea?.styleLabel === 'string' ? body.idea.styleLabel : undefined,
      sceneLabel: typeof body.idea?.sceneLabel === 'string' ? body.idea.sceneLabel : undefined,
      characterRefCount: typeof body.idea?.characterRefCount === 'number' ? body.idea.characterRefCount : undefined,
      styleRefEnabled: typeof body.idea?.styleRefEnabled === 'boolean' ? body.idea.styleRefEnabled : undefined,
      sceneRefEnabled: typeof body.idea?.sceneRefEnabled === 'boolean' ? body.idea.sceneRefEnabled : undefined,
      prevShotRefEnabled: typeof body.idea?.prevShotRefEnabled === 'boolean' ? body.idea.prevShotRefEnabled : undefined,
    }
    const input = { idea, shots, instruction, scope: normalizeRefineScope(body.scope) }
    const runtime = readAiRuntimeConfig()
    if (!isEndpointConfigured(runtime.llm)) {
      sendJson(res, 200, { source: 'mock', ...applyLocalStoryboardRefine(input) })
      return
    }
    const refined = await requestParsedModelJson(
      runtime.llm,
      buildRefineStoryboardMessages(input),
      (content) => parseRefinedStoryboard(content, shots, idea, instruction, input.scope),
      { maxTokens: Math.min(16384, 4096 + shots.length * 1400), timeoutMs: 120000 },
    )
    sendJson(res, 200, { source: 'llm', ...refined })
  } catch (error) {
    const payload = asErrorPayload(error)
    sendJson(res, payload.status, payload.body)
  }
}

export async function handleGenerateImage(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method Not Allowed' })
    return
  }

  const runtime = readAiRuntimeConfig()
  if (!isEndpointConfigured(runtime.image)) {
    sendJson(res, 409, {
      error: '尚未配置生图 API Key，已准备回退到本地模拟示意。',
      code: 'NOT_CONFIGURED',
      fallback: true,
    })
    return
  }

  try {
    const body = (await parseJsonBody(req)) as {
      prompt?: string
      ideaId?: string
      shotId?: string
      attachReferenceImages?: boolean
      referenceImages?: unknown
    }
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : ''
    if (!prompt) {
      sendJson(res, 400, { error: '生图需要提供 Prompt。' })
      return
    }
    const ideaId = typeof body.ideaId === 'string' ? body.ideaId : undefined
    const shotId = typeof body.shotId === 'string' ? body.shotId : undefined
    const refs = body.attachReferenceImages === false ? [] : normalizeGenerateReferences(body.referenceImages)
    const canUseRefs =
      runtime.image.provider === 'wavespeed' && supportsWaveSpeedReferenceImages(runtime.image.model) && refs.length > 0
    const warning = refs.length > 0 && !canUseRefs ? UNSUPPORTED_REFERENCE_WARNING : undefined
    const promptWithNotes = canUseRefs ? appendReferenceNotes(prompt, refs) : prompt
    if (runtime.image.provider === 'wavespeed') {
      const images = canUseRefs ? refs.map((item) => imageUrlToWaveSpeedInput(item.imageUrl)) : undefined
      const dataUrl = await generateWaveSpeedImage(runtime.image, promptWithNotes, images)
      sendJson(res, 200, {
        source: 'ai',
        provider: 'wavespeed',
        imageUrl: persistImageDataUrl(dataUrl, ideaId, shotId),
        sourceFormat: 'url',
        warning,
      })
      return
    }
    const payload = await createImageGeneration(runtime.image, prompt)
    const resolved = await resolveGeneratedImage(payload)
    sendJson(res, 200, {
      source: 'ai',
      provider: 'openai',
      imageUrl: persistImageDataUrl(resolved.imageUrl, ideaId, shotId),
      sourceFormat: resolved.sourceFormat,
      warning,
    })
  } catch (error) {
    const payload = asErrorPayload(error)
    sendJson(res, payload.status, payload.body)
  }
}
