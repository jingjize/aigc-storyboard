import type { CameraMove, Shot, ShotScale } from '../../src/types/storyboard'
import { formatVideoPromptAudioLine, promptHasDefaultNoBgmLine, userRequestedBgm } from './audioCanon'
import { countSpokenChars } from './dialoguePacing'
import { annotateReferenceImageIndexes } from './referenceImageIndex'
import {
  buildReferenceInstruction,
  buildSceneReferenceNote,
  enrichImagePrompt,
  enrichShotPrompts,
  hasReferenceInstruction,
  hasSceneReferenceInstruction,
  type PromptReferenceContext,
} from './promptCanon'
import { parseModelJson, StoryboardParseError } from './jsonExtract'
import { CAMERA_MOVES, SHOT_SCALES } from './types'
import { applyComposedVideoPrompts, deriveBeatsFromShot, ensureAntiRushLine, normalizeBeats, shouldRecomposeVideoPrompt, syncShotFromBeats } from './shotBeats'

export type RefineShotScope = 'all' | 'video' | 'image'

export interface RefineShotContext {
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

export interface RefineShotInput {
  idea: RefineShotContext
  shot: Shot
  instruction: string
  scope?: RefineShotScope
}

const STYLE_CONFLICT_MARKERS = [
  '日系赛璐璐 · 霓虹雨雾 · 电影级景深',
  '日系赛璐璐结合写实',
  '日系赛璐璐结合',
  '日系赛璐璐',
  '霓虹雨雾',
  '赛璐璐结合',
  '赛璐璐',
  'anime cel-shaded',
  'cel-shaded',
  '二次元画风',
]

const SCENE_CONFLICT_MARKERS = [
  '暴雨中的未来都市天台',
  '雨夜巷口',
  '雨夜天台',
  '雨夜',
  '暴雨',
  '雨幕',
  '夜雨',
]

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

export function normalizeRefineScope(value: unknown): RefineShotScope {
  return value === 'video' || value === 'image' ? value : 'all'
}

export function stripAspectCliFlags(text: string): string {
  return text
    .replace(/\s*--ar\s*16\s*:\s*9/gi, '')
    .replace(/\s*--aspect(?:-ratio)?\s*16\s*:\s*9/gi, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([。．.，,])/g, '$1')
    .trim()
}

function instructionWantsLiveAction(instruction: string): boolean {
  return /实拍|写实|手机实拍|真实手机|live[- ]?action|photoreal/i.test(instruction)
}

export function instructionWantsParkDay(instruction: string): boolean {
  return /公园/.test(instruction) && /白天|真实|换|改|统一|背景/.test(instruction)
}

export function instructionWantsDropCelStyle(instruction: string): boolean {
  return /去掉.*(?:日系)?赛璐璐|去掉.*二次元|去二次元画风|去掉日系/.test(instruction)
}

export function replaceConflictingStyle(text: string, instruction: string): string {
  let next = text
  const liveAction = instructionWantsLiveAction(instruction)
  const parkDay = instructionWantsParkDay(instruction)
  const dropCel = instructionWantsDropCelStyle(instruction) || liveAction || parkDay
  if (!liveAction && !parkDay && !dropCel) return stripAspectCliFlags(next)
  if (dropCel) {
    for (const marker of STYLE_CONFLICT_MARKERS) {
      next = next.replaceAll(marker, '')
    }
  }
  if (parkDay) {
    for (const marker of SCENE_CONFLICT_MARKERS) {
      next = next.replaceAll(marker, '')
    }
  }
  next = next.replace(/[，,]{2,}/g, '，').replace(/（\s*）/g, '').replace(/\(\s*\)/g, '')
  if (parkDay && !/公园/.test(next)) {
    next = `${next.replace(/[。．.]$/, '')}。背景统一换成白天真实公园`
  } else if (liveAction && !/实拍|写实|live[- ]?action|photoreal/i.test(next)) {
    next = `${next.replace(/[。．.]$/, '')}。背景改为真实手机实拍写实风，角色保留二次元破次元同框`
  }
  return stripAspectCliFlags(next)
}

export function keepPreviewFields(next: Shot, current: Shot): Shot {
  return {
    ...next,
    id: current.id,
    order: current.order,
    imageUrl: current.imageUrl,
    imageSource: current.imageSource,
    imageLabel: current.imageLabel,
    usePrevShotRef: current.usePrevShotRef,
  }
}

function promptContext(idea: RefineShotContext, instruction: string, audio?: string): PromptReferenceContext {
  return {
    visualStyle: idea.visualStyle,
    characterLabels: idea.characterLabels,
    styleLabel: idea.styleLabel,
    sceneLabel: idea.sceneLabel,
    characterRefCount: idea.characterRefCount,
    styleRefEnabled: idea.styleRefEnabled,
    sceneRefEnabled: idea.sceneRefEnabled ?? idea.sceneLabel !== undefined,
    prevShotRefEnabled: idea.prevShotRefEnabled,
    allowBgm: userRequestedBgm(instruction) || userRequestedBgm(audio),
  }
}

function ensureVideoPromptGuards(
  prompt: string,
  shot: Shot,
  context: PromptReferenceContext,
  language: 'zh' | 'en',
): string {
  let next = prompt.trim()
  if (!hasReferenceInstruction(next)) {
    const note = buildReferenceInstruction(context, language)
    next = next ? `${note}\n${next}` : note
  } else if (context.sceneLabel !== undefined && !hasSceneReferenceInstruction(next)) {
    const sceneNote = buildSceneReferenceNote(context, language)
    const lines = next.split('\n')
    const refIndex = lines.findIndex((line) => hasReferenceInstruction(line) || /人物外观严格参考|character appearance strictly follows/i.test(line))
    const index = refIndex >= 0 ? refIndex : 0
    lines[index] = `${lines[index]}${language === 'en' ? '; ' : '，'}${sceneNote}`
    next = lines.join('\n')
  }
  const allowBgm = Boolean(context.allowBgm)
  if (!allowBgm && !promptHasDefaultNoBgmLine(next)) {
    next = `${next}\n${formatVideoPromptAudioLine(shot.audio, language, false)}`
  }
  const hasSpoken =
    countSpokenChars(shot.subtitle) > 0 || (shot.beats ?? []).some((beat) => countSpokenChars(beat.dialogue || '') > 0)
  return annotateReferenceImageIndexes(ensureAntiRushLine(next, language, hasSpoken), context, language)
}

function keepOrComposeVideoPrompt(
  shot: Shot,
  llmPrompt: string,
  context: PromptReferenceContext,
  language: 'zh' | 'en',
): string {
  const trimmed = llmPrompt.trim()
  const kept =
    trimmed && !shouldRecomposeVideoPrompt(trimmed, shot.durationSec, shot.audio)
      ? trimmed
      : (() => {
          const composed = applyComposedVideoPrompts(syncShotFromBeats({ ...shot, beats: deriveBeatsFromShot(shot) }), context)
          return language === 'en' ? composed.videoPromptEn || composed.videoPrompt : composed.videoPrompt
        })()
  return ensureVideoPromptGuards(kept, shot, context, language)
}

function applyScope(next: Shot, current: Shot, scope: RefineShotScope): Shot {
  if (scope === 'video') {
    return keepPreviewFields(
      {
        ...current,
        beats: next.beats,
        videoPrompt: next.videoPrompt,
        videoPromptEn: next.videoPromptEn,
      },
      current,
    )
  }
  if (scope === 'image') {
    return keepPreviewFields(
      {
        ...current,
        imagePrompt: next.imagePrompt,
        imagePromptEn: next.imagePromptEn,
      },
      current,
    )
  }
  return keepPreviewFields(next, current)
}

export function summarizeShot(shot?: Pick<Shot, 'scale' | 'cameraMove' | 'durationSec' | 'sceneDescription' | 'subtitle'> | null): string {
  if (!shot) return '无'
  return `${shot.scale} / ${shot.cameraMove} / ${shot.durationSec}s；画面：${shot.sceneDescription}；台词：${shot.subtitle || '无台词，仅环境音'}`
}

export function buildRefineShotMessages(input: RefineShotInput): Array<{ role: 'system' | 'user'; content: string }> {
  const scope = normalizeRefineScope(input.scope)
  const refs: PromptReferenceContext = {
    visualStyle: input.idea.visualStyle,
    characterLabels: input.idea.characterLabels,
    styleLabel: input.idea.styleLabel,
    sceneLabel: input.idea.sceneLabel,
  }
  const scopeRule =
    scope === 'video'
      ? '本次 scope=video：只重写 beats 与 videoPrompt / videoPromptEn。imagePrompt / imagePromptEn 必须原样返回，不要改首帧生图 Prompt。'
      : scope === 'image'
        ? '本次 scope=image：只重写 imagePrompt / imagePromptEn。beats、videoPrompt / videoPromptEn 必须原样返回，不要改生视频 Prompt。'
        : '本次 scope=all：按用户指令同步重写脚本字段、beats、videoPrompt / videoPromptEn 与 imagePrompt / imagePromptEn。'
  return [
    {
      role: 'system',
      content: [
        '你是分镜导演，负责按用户指令精准修改单个镜头。只输出 JSON，不要解释。',
        'JSON 字符串里的中文对话使用中文全角引号 “”，不要写未转义的英文双引号。',
        '必须严格按用户的 instruction 和 scope 重写对应字段，不要擅自扩大或缩小修改范围。',
        scopeRule,
        'JSON 必须包含：shotType, cameraMove, durationSec, visual, dialogue, audio, beats, imagePrompt, imagePromptEn, videoPrompt, videoPromptEn。',
        `shotType 只能是：${SHOT_SCALES.join('、')}。cameraMove 只能是：${CAMERA_MOVES.join('、')}。`,
        'beats 为时间段数组，每段含 startSec, endSec, shotType, cameraMove, action, dialogue。6-8 秒镜头拆成 2-3 段不同景别/运镜。',
        'imagePrompt / videoPrompt 用简体中文，imagePromptEn / videoPromptEn 用专业英文。',
        'videoPrompt 按 beats 换行：第 1 行参考约束，随后每段一行 0-3s｜全景｜推镜：动作（台词：……），尾行默认写「无 BGM，保留音效：……」。英文写 No BGM, keep SFX: ...。',
        '若用户指令要求改画风，必须替换或删除旧 Prompt 中冲突的画风描述，例如去掉旧的「日系赛璐璐结合」，绝不把新旧冲突词拼接在一起。',
        'imagePrompt / imagePromptEn 必须是干净的静态首帧画面描述，不要把多段连续动作「先…随后…」直接照搬进去。',
        'imagePrompt / imagePromptEn 不要输出 --ar 16:9 这类 Midjourney 命令行参数，画幅已由接口参数控制。',
        '默认不要 BGM / 背景音乐 / 配乐，仅保留环境音、拟音、动作音效。只有修改指令明确要求加 BGM/配乐时才写 BGM。',
        '必须保留人物/画风参考，以及精确台词：谁说话 + 带引号原话 + 口型提示。无台词则写无台词，仅环境音。',
        '语速硬约束：若本镜有台词，durationSec 必须满足 >= ceil(台词字数 / 3.5) + 1。含台词节拍优先分配足够秒数；切画面放到后段无台词缓冲。',
        '有台词的节拍必须写防抢跑约束：中文「说话段保持镜头对准说话人，完整说完本段台词后再切画面」，英文「Keep camera on the speaker until the line finishes before cutting」。后续无台词切镜段必须明确标出无台词。',
        input.idea.sceneLabel !== undefined
          ? '已提供场景参考图，中英文 Prompt 必须写：场景严格参考场景参考图中的空间布局与光影 / Scene strictly follows the scene reference image layout and lighting。'
          : '未提供场景参考图时不要写场景参考图说明。',
        '每张实际启用的参考图都要按连续编号标注 @image N：先人物参考图，再画风参考图，再场景参考图；未上传的参考图不占号。中英文编号必须一致。',
        '禁止空洞套话，例如“主体进入画面并建立动作起点”“主体推进核心动作”“主体完成收束动作”。',
        '保持与前后镜头连贯，不要改成另一个故事。',
      ].join('\n'),
    },
    {
      role: 'user',
      content: [
        '任务：修改本镜 / refine-shot',
        `修改范围 / scope：${scope}`,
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
  const scope = normalizeRefineScope(input.scope)
  const context = promptContext(input.idea, instruction, input.shot.audio)
  const next: Shot = { ...input.shot, beats: deriveBeatsFromShot(input.shot) }

  if (scope !== 'image') {
    if (/运镜|电影/.test(instruction) && next.cameraMove === '固定') next.cameraMove = '推镜'
    if (/运镜|电影/.test(instruction) && next.cameraMove === '推镜') next.cameraMove = '跟镜'
    if (/细化|动作|0-/.test(instruction)) {
      next.sceneDescription = `${next.sceneDescription.replace(/（AI 细化）$/, '')}（AI 细化）`
    }
    if (/台词|对白|润色/.test(instruction) && next.subtitle && !next.subtitle.includes('无台词')) {
      next.subtitle = next.subtitle.includes('语气更清楚') ? next.subtitle : `${next.subtitle.replace(/。?$/, '')}，语气更清楚。`
    }
    if (instruction && !/细化|动作|运镜|台词|参考|实拍|写实/.test(instruction)) {
      next.sceneDescription = `${next.sceneDescription}（按指令调整：${instruction}）`
    }
    next.beats = (next.beats ?? []).map((beat, index) => ({
      ...beat,
      cameraMove: index === 0 ? next.cameraMove : /运镜|电影/.test(instruction) && index === 1 ? '跟拍' : beat.cameraMove,
      action: /细化|动作|0-|实拍|写实/.test(instruction) ? `${beat.action.replace(/（AI 细化）$/, '')}（AI 细化）` : beat.action,
      dialogue:
        beat.dialogue && /台词|对白|润色/.test(instruction) && !beat.dialogue.includes('无台词') ? next.subtitle : beat.dialogue,
    }))
  }

  if (scope !== 'video') {
    const still = stripAspectCliFlags(next.sceneDescription.replace(/（.*?）/g, '').trim() || '主体清晰可读')
    const liveAction = instructionWantsLiveAction(instruction)
      ? '背景为真实手机实拍写实风，角色保留二次元破次元同框'
      : `画面风格跟随「${input.idea.visualStyle}」`
    next.imagePrompt = replaceConflictingStyle(
      `首帧静帧，${next.scale}，${still}，${liveAction}。人物外观严格参考人物参考图，画面风格与色调严格参考画风参考图`,
      instruction,
    )
    next.imagePromptEn = replaceConflictingStyle(
      `static first frame, ${next.scale}, ${still}, ${
        instructionWantsLiveAction(instruction)
          ? 'photoreal smartphone live-action background, anime character composited in the same frame'
          : 'cinematic lighting'
      }. character appearance strictly follows the character reference image; visual style and color tone strictly follow the style reference image`,
      instruction,
    )
  } else {
    next.imagePrompt = input.shot.imagePrompt
    next.imagePromptEn = input.shot.imagePromptEn
  }

  if (scope === 'image') {
    return keepPreviewFields(
      {
        ...input.shot,
        imagePrompt: enrichImagePrompt(replaceConflictingStyle(next.imagePrompt, instruction), context, 'zh'),
        imagePromptEn: enrichImagePrompt(replaceConflictingStyle(next.imagePromptEn || '', instruction), context, 'en'),
      },
      input.shot,
    )
  }

  next.videoPrompt = ''
  next.videoPromptEn = ''
  const enriched = enrichShotPrompts(next, context)
  const withStyle = {
    ...enriched,
    imagePrompt: scope === 'video' ? input.shot.imagePrompt : replaceConflictingStyle(enriched.imagePrompt, instruction),
    imagePromptEn:
      scope === 'video' ? input.shot.imagePromptEn : replaceConflictingStyle(enriched.imagePromptEn || '', instruction),
    videoPrompt: replaceConflictingStyle(enriched.videoPrompt, instruction),
    videoPromptEn: replaceConflictingStyle(enriched.videoPromptEn || '', instruction),
  }
  return applyScope(withStyle, input.shot, scope)
}

export function parseRefinedShot(
  raw: string,
  current: Shot,
  context: RefineShotContext,
  instruction = '',
  scopeValue: unknown = 'all',
): Shot {
  const scope = normalizeRefineScope(scopeValue)
  let parsed: unknown
  try {
    parsed = parseModelJson(raw)
  } catch (error) {
    if (error instanceof StoryboardParseError) throw error
    throw new StoryboardParseError('单镜头完善 JSON 无法解析。')
  }
  const root = asRecord(parsed)
  const record = asRecord(root?.shot) ?? root
  if (!record) throw new StoryboardParseError('单镜头完善结果缺少镜头对象。')
  const durationSec = Math.max(1, Math.round(pickNumber(record, ['durationSec', 'duration', '时长']) ?? current.durationSec))
  const parsedBeats = normalizeBeats(record.beats, durationSec)
  const llmVideoPrompt = pickString(record, ['videoPrompt', 'videoPromptZh', '生视频 Prompt'])
  const llmVideoPromptEn = pickString(record, ['videoPromptEn', 'englishVideoPrompt'])
  const llmImagePrompt = stripAspectCliFlags(pickString(record, ['imagePrompt', 'imagePromptZh', '生图 Prompt']))
  const llmImagePromptEn = stripAspectCliFlags(pickString(record, ['imagePromptEn', 'englishImagePrompt']))
  const refs = promptContext(context, instruction, pickString(record, ['audio', 'bgm', '音效']) || current.audio)

  const drafted: Shot = {
    ...current,
    scale: normalizeScale(pickString(record, ['shotType', 'scale', 'shotScale', '景别']), current.scale),
    cameraMove: normalizeMove(pickString(record, ['cameraMove', 'camera', '运镜']), current.cameraMove),
    durationSec,
    sceneDescription: pickString(record, ['visual', 'sceneDescription', '画面', '画面描述']) || current.sceneDescription,
    subtitle: pickString(record, ['dialogue', 'subtitle', '台词', '旁白']) || current.subtitle,
    audio: pickString(record, ['audio', 'bgm', '音效']) || current.audio,
    imagePrompt: replaceConflictingStyle(llmImagePrompt || current.imagePrompt, instruction),
    imagePromptEn: replaceConflictingStyle(llmImagePromptEn || current.imagePromptEn || '', instruction),
    videoPrompt: llmVideoPrompt || current.videoPrompt,
    videoPromptEn: llmVideoPromptEn || current.videoPromptEn,
    beats: parsedBeats.length ? parsedBeats : current.beats,
  }

  if (scope === 'image') {
    return keepPreviewFields(
      {
        ...current,
        imagePrompt: enrichImagePrompt(drafted.imagePrompt, refs, 'zh'),
        imagePromptEn: enrichImagePrompt(drafted.imagePromptEn || '', refs, 'en'),
      },
      current,
    )
  }

  const videoPrompt = keepOrComposeVideoPrompt(drafted, replaceConflictingStyle(drafted.videoPrompt, instruction), refs, 'zh')
  const videoPromptEn = keepOrComposeVideoPrompt(
    drafted,
    replaceConflictingStyle(drafted.videoPromptEn || '', instruction),
    refs,
    'en',
  )

  if (scope === 'video') {
    return keepPreviewFields(
      {
        ...current,
        beats: drafted.beats,
        videoPrompt,
        videoPromptEn,
      },
      current,
    )
  }

  const enriched = enrichShotPrompts(
    {
      ...drafted,
      videoPrompt,
      videoPromptEn,
    },
    refs,
  )
  return keepPreviewFields(
    {
      ...enriched,
      imagePrompt: replaceConflictingStyle(stripAspectCliFlags(enriched.imagePrompt), instruction),
      imagePromptEn: replaceConflictingStyle(stripAspectCliFlags(enriched.imagePromptEn || ''), instruction),
      videoPrompt: ensureVideoPromptGuards(replaceConflictingStyle(videoPrompt, instruction), enriched, refs, 'zh'),
      videoPromptEn: ensureVideoPromptGuards(replaceConflictingStyle(videoPromptEn, instruction), enriched, refs, 'en'),
    },
    current,
  )
}
