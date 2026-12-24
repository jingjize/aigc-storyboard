import type { CameraMove, Shot, ShotScale } from '../../src/types/storyboard'
import { userRequestedBgm } from './audioCanon'
import { enrichShotPrompts, type PromptReferenceContext } from './promptCanon'
import { extractJsonText, StoryboardParseError } from './parseStoryboard'
import { CAMERA_MOVES, SHOT_SCALES } from './types'
import { deriveBeatsFromShot, normalizeBeats } from './shotBeats'

export interface RefineShotContext {
  title: string
  visualStyle: string
  characterLabels?: string[]
  styleLabel?: string
  sceneLabel?: string
  prevShotSummary?: string
  nextShotSummary?: string
}

export interface RefineShotInput {
  idea: RefineShotContext
  shot: Shot
  instruction: string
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

function normalizeScale(value: string, fallback: ShotScale): ShotScale {
  return SHOT_SCALES.find((item) => value.includes(item)) ?? fallback
}

function normalizeMove(value: string, fallback: CameraMove): CameraMove {
  return CAMERA_MOVES.find((item) => value.includes(item)) ?? fallback
}

export function summarizeShot(shot?: Pick<Shot, 'scale' | 'cameraMove' | 'durationSec' | 'sceneDescription' | 'subtitle'> | null): string {
  if (!shot) return '无'
  return `${shot.scale} / ${shot.cameraMove} / ${shot.durationSec}s；画面：${shot.sceneDescription}；台词：${shot.subtitle || '无台词，仅环境音'}`
}

export function buildRefineShotMessages(input: RefineShotInput): Array<{ role: 'system' | 'user'; content: string }> {
  const refs: PromptReferenceContext = {
    visualStyle: input.idea.visualStyle,
    characterLabels: input.idea.characterLabels,
    styleLabel: input.idea.styleLabel,
    sceneLabel: input.idea.sceneLabel,
  }
  return [
    {
      role: 'system',
      content: [
        '你是分镜导演，负责按用户指令完善单个镜头。只输出 JSON，不要解释。',
        'JSON 必须包含：shotType, cameraMove, durationSec, visual, dialogue, audio, beats, imagePrompt, imagePromptEn, videoPrompt, videoPromptEn。',
        `shotType 只能是：${SHOT_SCALES.join('、')}。cameraMove 只能是：${CAMERA_MOVES.join('、')}。`,
        'beats 为时间段数组，每段含 startSec, endSec, shotType, cameraMove, action, dialogue。6-8 秒镜头拆成 2-3 段不同景别/运镜。',
        'imagePrompt / videoPrompt 用简体中文，imagePromptEn / videoPromptEn 用专业英文。',
        'videoPrompt 按 beats 换行：第 1 行参考约束，随后每段一行 0-3s｜全景｜推镜：动作（台词：……），尾行默认写「无 BGM，保留音效：……」。英文写 No BGM, keep SFX: ...。',
        '默认不要 BGM / 背景音乐 / 配乐，仅保留环境音、拟音、动作音效。只有修改指令明确要求加 BGM/配乐时才写 BGM。',
        '必须保留人物/画风参考，以及精确台词：谁说话 + 带引号原话 + 口型提示。无台词则写无台词，仅环境音。',
        input.idea.sceneLabel !== undefined
          ? '已提供场景参考图，中英文 Prompt 必须写：场景严格参考场景参考图中的空间布局与光影 / Scene strictly follows the scene reference image\'s layout and lighting。'
          : '未提供场景参考图时不要写场景参考图说明。',
        '禁止空洞套话，例如“主体进入画面并建立动作起点”“主体推进核心动作”“主体完成收束动作”。',
        '保持与前后镜头连贯，不要改成另一个故事。',
      ].join('\n'),
    },
    {
      role: 'user',
      content: [
        '任务：完善本镜 / refine-shot',
        `点子标题：${input.idea.title}`,
        `视觉风格：${input.idea.visualStyle}`,
        `人物参考：${refs.characterLabels?.join('、') || '未提供具体角色名'}`,
        `画风参考：${refs.styleLabel || input.idea.visualStyle}`,
        refs.sceneLabel !== undefined ? `场景参考：${refs.sceneLabel}` : '场景参考：未提供',
        `上一镜：${input.idea.prevShotSummary || '无'}`,
        `下一镜：${input.idea.nextShotSummary || '无'}`,
        `当前镜头：${JSON.stringify({
          scale: input.shot.scale,
          cameraMove: input.shot.cameraMove,
          durationSec: input.shot.durationSec,
          sceneDescription: input.shot.sceneDescription,
          subtitle: input.shot.subtitle,
          audio: input.shot.audio ?? '',
          beats: input.shot.beats ?? [],
          imagePrompt: input.shot.imagePrompt,
          videoPrompt: input.shot.videoPrompt,
          imagePromptEn: input.shot.imagePromptEn ?? '',
          videoPromptEn: input.shot.videoPromptEn ?? '',
        })}`,
        `修改指令：${input.instruction}`,
      ].join('\n'),
    },
  ]
}

export function applyLocalShotRefine(input: RefineShotInput): Shot {
  const instruction = input.instruction.trim()
  const next: Shot = { ...input.shot, beats: deriveBeatsFromShot(input.shot) }
  if (/运镜|电影/.test(instruction) && next.cameraMove === '固定') next.cameraMove = '推镜'
  if (/运镜|电影/.test(instruction) && next.cameraMove === '推镜') next.cameraMove = '跟镜'
  if (/细化|动作|0-/.test(instruction)) {
    next.sceneDescription = `${next.sceneDescription.replace(/（AI 细化）$/, '')}（AI 细化）`
  }
  if (/台词|对白|润色/.test(instruction) && next.subtitle && !next.subtitle.includes('无台词')) {
    next.subtitle = next.subtitle.includes('语气更清楚') ? next.subtitle : `${next.subtitle.replace(/。?$/, '')}，语气更清楚。`
  }
  if (/参考/.test(instruction)) {
    next.imagePrompt = `${next.imagePrompt}。按修改指令强化参考图一致性`
  }
  if (instruction && !/细化|动作|运镜|台词|参考/.test(instruction)) {
    next.sceneDescription = `${next.sceneDescription}（按指令调整：${instruction}）`
  }
  next.beats = (next.beats ?? []).map((beat, index) => ({
    ...beat,
    cameraMove: index === 0 ? next.cameraMove : /运镜|电影/.test(instruction) && index === 1 ? '跟拍' : beat.cameraMove,
    action: /细化|动作|0-/.test(instruction) ? `${beat.action.replace(/（AI 细化）$/, '')}（AI 细化）` : beat.action,
    dialogue: beat.dialogue && /台词|对白|润色/.test(instruction) && !beat.dialogue.includes('无台词')
      ? next.subtitle
      : beat.dialogue,
  }))
  next.videoPrompt = ''
  next.videoPromptEn = ''
  return enrichShotPrompts(next, {
    visualStyle: input.idea.visualStyle,
    characterLabels: input.idea.characterLabels,
    styleLabel: input.idea.styleLabel,
    sceneLabel: input.idea.sceneLabel,
    allowBgm: userRequestedBgm(instruction) || userRequestedBgm(input.shot.audio),
  })
}

export function parseRefinedShot(raw: string, current: Shot, context: RefineShotContext, instruction = ''): Shot {
  let parsed: unknown
  try {
    parsed = JSON.parse(extractJsonText(raw)) as unknown
  } catch (error) {
    if (error instanceof StoryboardParseError) throw error
    throw new StoryboardParseError('单镜头完善 JSON 无法解析。')
  }
  const root = asRecord(parsed)
  const record = asRecord(root?.shot) ?? root
  if (!record) throw new StoryboardParseError('单镜头完善结果缺少镜头对象。')
  const durationSec = Math.max(1, Math.round(pickNumber(record, ['durationSec', 'duration', '时长']) ?? current.durationSec))
  const parsedBeats = normalizeBeats(record.beats, durationSec)
  const next: Shot = {
    ...current,
    scale: normalizeScale(pickString(record, ['shotType', 'scale', 'shotScale', '景别']), current.scale),
    cameraMove: normalizeMove(pickString(record, ['cameraMove', 'camera', '运镜']), current.cameraMove),
    durationSec,
    sceneDescription: pickString(record, ['visual', 'sceneDescription', '画面', '画面描述']) || current.sceneDescription,
    subtitle: pickString(record, ['dialogue', 'subtitle', '台词', '旁白']) || current.subtitle,
    audio: pickString(record, ['audio', 'bgm', '音效']) || current.audio,
    imagePrompt: pickString(record, ['imagePrompt', 'imagePromptZh', '生图 Prompt']) || current.imagePrompt,
    videoPrompt: parsedBeats.length ? '' : pickString(record, ['videoPrompt', 'videoPromptZh', '生视频 Prompt']) || current.videoPrompt,
    imagePromptEn: pickString(record, ['imagePromptEn', 'englishImagePrompt']) || current.imagePromptEn,
    videoPromptEn: parsedBeats.length ? '' : pickString(record, ['videoPromptEn', 'englishVideoPrompt']) || current.videoPromptEn,
    beats: parsedBeats.length ? parsedBeats : current.beats,
    imageUrl: current.imageUrl,
    imageSource: current.imageSource,
    imageLabel: current.imageLabel,
  }
  return enrichShotPrompts(next, {
    visualStyle: context.visualStyle,
    characterLabels: context.characterLabels,
    styleLabel: context.styleLabel,
    sceneLabel: context.sceneLabel,
    allowBgm: userRequestedBgm(instruction) || userRequestedBgm(next.audio) || userRequestedBgm(current.audio),
  })
}
