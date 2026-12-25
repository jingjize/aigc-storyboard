import type { CameraMove, Shot, ShotScale, StoryboardPlan, StyleTemplate } from '../../src/types/storyboard'
import { applyTemplateKeywords } from './templateKeywords'
import { CAMERA_MOVES, SHOT_SCALES } from './types'
import { planShotDialogue } from './dialoguePacing'
import { enrichShotPrompts, type PromptReferenceContext } from './promptCanon'
import { fallbackMove, fallbackScale } from './storyboardPrompt'
import { ensureDialoguePacingBeats, normalizeBeats } from './shotBeats'

export class StoryboardParseError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'StoryboardParseError'
  }
}

function uid(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

export function extractJsonText(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) throw new StoryboardParseError('模型返回为空，无法解析分镜 JSON。')

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = (fenced?.[1] ?? trimmed).trim()

  const objectStart = candidate.indexOf('{')
  const arrayStart = candidate.indexOf('[')
  let start = -1
  if (objectStart >= 0 && arrayStart >= 0) start = Math.min(objectStart, arrayStart)
  else start = Math.max(objectStart, arrayStart)
  if (start < 0) {
    throw new StoryboardParseError('模型返回中未找到 JSON 对象或数组。')
  }

  const sliced = candidate.slice(start)
  const endObject = sliced.lastIndexOf('}')
  const endArray = sliced.lastIndexOf(']')
  const end = Math.max(endObject, endArray)
  if (end < 0) {
    throw new StoryboardParseError('模型返回的 JSON 不完整。')
  }
  return sliced.slice(0, end + 1)
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

function pickString(record: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = record[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
    if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  }
  return ''
}

function pickNumber(record: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const value = record[key]
    if (typeof value === 'number' && Number.isFinite(value)) return value
    if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value)
  }
  return null
}

function normalizeScale(value: string, index: number, template?: StyleTemplate): ShotScale {
  const matched = SHOT_SCALES.find((item) => value.includes(item))
  if (matched) return matched
  return fallbackScale(index, template?.recommendedShots[index % (template.recommendedShots.length || 1)])
}

function normalizeMove(value: string, index: number, template?: StyleTemplate): CameraMove {
  const matched = CAMERA_MOVES.find((item) => value.includes(item))
  if (matched) return matched
  return fallbackMove(index, template?.recommendedShots[index % (template.recommendedShots.length || 1)])
}

function collectShotRecords(parsed: unknown): Record<string, unknown>[] {
  if (Array.isArray(parsed)) {
    return parsed.map(asRecord).filter((item): item is Record<string, unknown> => Boolean(item))
  }
  const root = asRecord(parsed)
  if (!root) throw new StoryboardParseError('分镜 JSON 根节点必须是对象或数组。')
  const list = root.shots ?? root.storyboard ?? root.scenes ?? root.镜头
  if (!Array.isArray(list) || list.length === 0) {
    throw new StoryboardParseError('分镜 JSON 缺少 shots 数组。')
  }
  return list.map(asRecord).filter((item): item is Record<string, unknown> => Boolean(item))
}

function distributeDurations(total: number, count: number): number[] {
  const safeTotal = Math.max(count, total)
  const base = Math.floor(safeTotal / count)
  const rest = safeTotal - base * count
  return Array.from({ length: count }, (_, i) => base + (i < rest ? 1 : 0))
}

export function parseStoryboardContent(
  raw: string,
  options: {
    targetDurationSec: number
    visualStyle: string
    template?: StyleTemplate
    references?: PromptReferenceContext
    shotCount?: number
    plan?: StoryboardPlan
  },
): Shot[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(extractJsonText(raw)) as unknown
  } catch (error) {
    if (error instanceof StoryboardParseError) throw error
    throw new StoryboardParseError('模型返回的 JSON 无法解析，请重试或改用本地模拟生成。')
  }

  const records = collectShotRecords(parsed)
  if (records.length === 0) {
    throw new StoryboardParseError('模型没有返回任何有效镜头。')
  }

  const desiredCount =
    typeof options.shotCount === 'number' && options.shotCount > 0
      ? Math.max(1, Math.round(options.shotCount))
      : options.plan?.shots.length || records.length
  const alignedRecords = records.slice(0, desiredCount)
  while (alignedRecords.length < desiredCount) {
    const planShot = options.plan?.shots[alignedRecords.length]
    alignedRecords.push({
      scale: '中景',
      cameraMove: '固定',
      durationSec: planShot?.durationSec,
      sceneDescription: planShot?.visual || `镜头 ${alignedRecords.length + 1}`,
      subtitle: planShotDialogue(planShot),
    })
  }
  const plannedDurations = options.plan?.shots.map((shot) => shot.durationSec)
  const fallbackDurations = distributeDurations(options.targetDurationSec, alignedRecords.length)

  const shots = alignedRecords.map((record, index) => {
    const duration = pickNumber(record, ['durationSec', 'duration', '时长', 'seconds'])
    const sceneDescription =
      pickString(record, ['sceneDescription', 'description', '画面描述', '画面', 'scene']) ||
      `镜头 ${index + 1}：围绕「${options.visualStyle}」展开画面。`
    const plannedDialogue = options.plan?.shots[index] ? planShotDialogue(options.plan.shots[index]) : ''
    const lockPlanDialogue = Boolean(plannedDialogue)
    const subtitle = plannedDialogue || pickString(record, ['subtitle', 'dialogue', 'narration', '台词', '旁白', '字幕'])
    const audio = pickString(record, ['audio', 'bgm', 'sfx', '音效', 'BGM', '音效/BGM'])
    let imagePrompt =
      pickString(record, ['imagePromptZh', 'imagePrompt', 'image_prompt', '生图 Prompt', '生图Prompt', 'prompt']) ||
      `分镜画面，${options.visualStyle}，电影感构图 --ar 16:9`
    let videoPrompt = lockPlanDialogue
      ? ''
      : pickString(record, ['videoPromptZh', 'videoPrompt', 'video_prompt', '生视频 Prompt', '生视频Prompt'])
    let imagePromptEn = pickString(record, ['imagePromptEn', 'image_prompt_en', 'englishImagePrompt'])
    let videoPromptEn = lockPlanDialogue ? '' : pickString(record, ['videoPromptEn', 'video_prompt_en', 'englishVideoPrompt'])
    const durationSec = Math.max(
      1,
      Math.round(
        plannedDurations?.[index] ?? duration ?? fallbackDurations[index] ?? 5,
      ),
    )
    const beats = ensureDialoguePacingBeats(
      {
        scale: normalizeScale(pickString(record, ['scale', 'shotScale', '景别']), index, options.template),
        cameraMove: normalizeMove(pickString(record, ['cameraMove', 'camera', '运镜']), index, options.template),
        durationSec,
        sceneDescription,
        subtitle,
        beats: lockPlanDialogue ? undefined : normalizeBeats(record.beats ?? record.时间段 ?? record.节拍, durationSec),
      },
    )

    if (!imagePrompt.includes('--ar 16:9')) {
      imagePrompt = `${imagePrompt} --ar 16:9`
    }
    if (imagePromptEn && !imagePromptEn.includes('--ar 16:9')) {
      imagePromptEn = `${imagePromptEn} --ar 16:9`
    }

    const enriched = enrichShotPrompts(
      {
        id: uid(),
        order: index,
        scale: normalizeScale(pickString(record, ['scale', 'shotScale', '景别']), index, options.template),
        cameraMove: normalizeMove(pickString(record, ['cameraMove', 'camera', '运镜']), index, options.template),
        durationSec,
        sceneDescription,
        imagePrompt,
        videoPrompt,
        imagePromptEn: imagePromptEn || undefined,
        videoPromptEn: videoPromptEn || undefined,
        subtitle,
        audio: audio || undefined,
        beats: beats.length ? beats : undefined,
      },
      {
        visualStyle: options.visualStyle,
        ...options.references,
      },
    )
    if (!options.template) return enriched
    return {
      ...enriched,
      imagePrompt: applyTemplateKeywords(enriched.imagePrompt, options.template.imagePromptKeywords),
      videoPrompt: applyTemplateKeywords(enriched.videoPrompt, options.template.videoPromptKeywords),
      imagePromptEn: enriched.imagePromptEn
        ? applyTemplateKeywords(enriched.imagePromptEn, options.template.imagePromptKeywords)
        : enriched.imagePromptEn,
      videoPromptEn: enriched.videoPromptEn
        ? applyTemplateKeywords(enriched.videoPromptEn, options.template.videoPromptKeywords)
        : enriched.videoPromptEn,
    }
  })

  const total = shots.reduce((sum, shot) => sum + shot.durationSec, 0)
  if (options.plan?.shots.length || total === options.targetDurationSec) return shots
  const redistributed = distributeDurations(options.targetDurationSec, shots.length)
  return shots.map((shot, index) => {
    const enriched = enrichShotPrompts(
      { ...shot, durationSec: redistributed[index], videoPrompt: '', videoPromptEn: '' },
      {
        visualStyle: options.visualStyle,
        ...options.references,
      },
    )
    if (!options.template) return enriched
    return {
      ...enriched,
      imagePrompt: applyTemplateKeywords(enriched.imagePrompt, options.template.imagePromptKeywords),
      videoPrompt: applyTemplateKeywords(enriched.videoPrompt, options.template.videoPromptKeywords),
      imagePromptEn: enriched.imagePromptEn
        ? applyTemplateKeywords(enriched.imagePromptEn, options.template.imagePromptKeywords)
        : enriched.imagePromptEn,
      videoPromptEn: enriched.videoPromptEn
        ? applyTemplateKeywords(enriched.videoPromptEn, options.template.videoPromptKeywords)
        : enriched.videoPromptEn,
    }
  })
}
