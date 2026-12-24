import type { IncomingMessage, ServerResponse } from 'node:http'
import { findTemplate } from './templateLookup'
import { readSharedStore } from '../sharedStore'
import type { IdeaTag, NewIdeaForm } from '../../src/types/storyboard'
import { isEndpointConfigured, readAiPublicConfig, readAiRuntimeConfig, writeAiRuntimeConfig } from './configStore'
import { readBody, sendJson } from './http'
import { persistImageDataUrl } from '../assets'
import { resolveGeneratedImage } from './imageResult'
import { AiUpstreamError, createChatCompletion, createImageGeneration, testEndpointConnectivity } from './openaiClient'
import { parseStoryboardContent, StoryboardParseError } from './parseStoryboard'
import { buildStoryboardMessages } from './storyboardPrompt'
import type { AiConfigUpdate, AiProviderKind } from './types'
import { generateWaveSpeedImage, testWaveSpeedConnectivity } from './wavespeedClient'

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
    const body = (await parseJsonBody(req)) as Partial<NewIdeaForm>
    const title = typeof body.title === 'string' ? body.title.trim() : ''
    if (!title) {
      sendJson(res, 400, { error: '生成分镜需要提供点子标题。' })
      return
    }
    const tags = Array.isArray(body.tags)
      ? body.tags.filter((tag): tag is IdeaTag => IDEA_TAGS.includes(tag as IdeaTag))
      : (['短视频'] as IdeaTag[])
    const visualStyle = typeof body.visualStyle === 'string' && body.visualStyle.trim() ? body.visualStyle.trim() : '电影感写实'
    const targetDurationSec =
      typeof body.targetDurationSec === 'number' && body.targetDurationSec > 0 ? body.targetDurationSec : 30
    const store = readSharedStore()
    const template = findTemplate(typeof body.templateId === 'string' ? body.templateId : undefined, store.customTemplates)

    const content = await createChatCompletion(
      runtime.llm,
      buildStoryboardMessages({
        title,
        tags: tags.length ? tags : ['短视频'],
        visualStyle,
        targetDurationSec,
        template,
      }),
    )
    const shots = parseStoryboardContent(content, { targetDurationSec, visualStyle, template })
    sendJson(res, 200, { source: 'llm', shots })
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
    const body = (await parseJsonBody(req)) as { prompt?: string; ideaId?: string; shotId?: string }
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : ''
    if (!prompt) {
      sendJson(res, 400, { error: '生图需要提供 Prompt。' })
      return
    }
    const ideaId = typeof body.ideaId === 'string' ? body.ideaId : undefined
    const shotId = typeof body.shotId === 'string' ? body.shotId : undefined
    if (runtime.image.provider === 'wavespeed') {
      const dataUrl = await generateWaveSpeedImage(runtime.image, prompt)
      sendJson(res, 200, {
        source: 'ai',
        provider: 'wavespeed',
        imageUrl: persistImageDataUrl(dataUrl, ideaId, shotId),
        sourceFormat: 'url',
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
    })
  } catch (error) {
    const payload = asErrorPayload(error)
    sendJson(res, payload.status, payload.body)
  }
}
