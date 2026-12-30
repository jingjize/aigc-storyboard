import type { Shot } from '../../src/types/storyboard'
import { analyzeDialoguePacing } from './dialoguePacing'
import { parseModelJson, StoryboardParseError } from './jsonExtract'
import {
  applyLocalShotRefine,
  instructionWantsParkDay,
  keepPreviewFields,
  normalizeRefineScope,
  parseRefinedShot,
  replaceConflictingStyle,
  stripAspectCliFlags,
  type RefineShotContext,
  type RefineShotScope,
} from './refineShot'
import { CAMERA_MOVES, SHOT_SCALES } from './types'

export type RefineStoryboardScope = RefineShotScope

export interface RefineStoryboardInput {
  idea: RefineShotContext
  shots: Shot[]
  instruction: string
  scope?: RefineStoryboardScope
}

export interface RefineStoryboardResult {
  shots: Shot[]
  visualStyle?: string
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

function shortenQuotedDialogue(text: string): string {
  return text.replace(/[“"「『](.+?)[”"」』]/g, (_matched, line: string) => {
    const spoken = line.trim()
    if (spoken.length <= 8) return `“${spoken}”`
    return `“${spoken.slice(0, 8)}”`
  })
}

function rewriteShotTexts(shot: Shot, instruction: string, scope: RefineStoryboardScope): Shot {
  const rewrite = (value: string | undefined) => (value ? replaceConflictingStyle(value, instruction) : value)
  if (scope === 'image') {
    return {
      ...shot,
      imagePrompt: stripAspectCliFlags(rewrite(shot.imagePrompt) || shot.imagePrompt),
      imagePromptEn: stripAspectCliFlags(rewrite(shot.imagePromptEn || '') || ''),
    }
  }
  if (scope === 'video') {
    return {
      ...shot,
      beats: (shot.beats ?? []).map((beat) => ({
        ...beat,
        action: rewrite(beat.action) || beat.action,
      })),
      videoPrompt: rewrite(shot.videoPrompt) || shot.videoPrompt,
      videoPromptEn: rewrite(shot.videoPromptEn || '') || shot.videoPromptEn,
    }
  }
  return {
    ...shot,
    sceneDescription: rewrite(shot.sceneDescription) || shot.sceneDescription,
    beats: (shot.beats ?? []).map((beat) => ({
      ...beat,
      action: rewrite(beat.action) || beat.action,
    })),
    imagePrompt: stripAspectCliFlags(rewrite(shot.imagePrompt) || shot.imagePrompt),
    imagePromptEn: stripAspectCliFlags(rewrite(shot.imagePromptEn || '') || ''),
    videoPrompt: rewrite(shot.videoPrompt) || shot.videoPrompt,
    videoPromptEn: rewrite(shot.videoPromptEn || '') || shot.videoPromptEn,
  }
}

function applyDialogueAndPacing(shot: Shot, instruction: string, scope: RefineStoryboardScope): Shot {
  if (scope === 'image') return shot
  let next = { ...shot, beats: shot.beats ? shot.beats.map((beat) => ({ ...beat })) : shot.beats }
  if (/压短台词|防切镜|抢跑/.test(instruction)) {
    next.subtitle = shortenQuotedDialogue(next.subtitle)
    next.beats = (next.beats ?? []).map((beat) => ({
      ...beat,
      dialogue: beat.dialogue ? shortenQuotedDialogue(beat.dialogue) : beat.dialogue,
    }))
  }
  if (/紧凑/.test(instruction)) {
    const pacing = analyzeDialoguePacing(next.subtitle, next.durationSec)
    const floor = Math.max(1, pacing.recommendedDurationSec ?? 1)
    next.durationSec = Math.max(floor, next.durationSec - 1)
  }
  const pacing = analyzeDialoguePacing(next.subtitle, next.durationSec)
  if (pacing.isTight && pacing.recommendedDurationSec) {
    next.durationSec = pacing.recommendedDurationSec
  }
  return next
}

function nextVisualStyle(current: string, instruction: string, llmStyle?: string): string | undefined {
  if (llmStyle?.trim()) return llmStyle.trim()
  if (instructionWantsParkDay(instruction)) return '白天真实公园'
  if (/实拍|写实/.test(instruction) && /去掉|去二次元|统一/.test(instruction)) return '真实实拍背景'
  return current
}

export function buildRefineStoryboardMessages(input: RefineStoryboardInput): Array<{ role: 'system' | 'user'; content: string }> {
  const scope = normalizeRefineScope(input.scope)
  const scopeRule =
    scope === 'video'
      ? '本次 scope=video：只重写全部镜头的 beats 与 videoPrompt / videoPromptEn。每镜 imagePrompt / imagePromptEn 必须原样返回。'
      : scope === 'image'
        ? '本次 scope=image：只重写全部镜头的 imagePrompt / imagePromptEn。每镜 beats、videoPrompt / videoPromptEn 必须原样返回。'
        : '本次 scope=all：按全局指令同步重写全部镜头的脚本字段、beats、videoPrompt / videoPromptEn 与 imagePrompt / imagePromptEn。'
  return [
    {
      role: 'system',
      content: [
        '你是分镜导演，负责按一条全局指令统一修改整部分镜。只输出 JSON，不要解释。',
        'JSON 字符串里的中文对话使用中文全角引号 “”，不要写未转义的英文双引号。',
        '必须返回与输入 shots 数量一致、顺序对应的完整镜头数组。不要增删镜头，不要打乱顺序。',
        '必须严格按用户的 instruction 和 scope 重写对应字段，不要擅自扩大或缩小修改范围。',
        scopeRule,
        'JSON 必须包含 shots 数组；若指令更换画风或场景，可同时返回更新后的 visualStyle。',
        '每个镜头必须包含：shotType, cameraMove, durationSec, visual, dialogue, audio, beats, imagePrompt, imagePromptEn, videoPrompt, videoPromptEn。',
        `shotType 只能是：${SHOT_SCALES.join('、')}。cameraMove 只能是：${CAMERA_MOVES.join('、')}。`,
        'beats 为时间段数组，每段含 startSec, endSec, shotType, cameraMove, action, dialogue。',
        'imagePrompt / videoPrompt 用简体中文，imagePromptEn / videoPromptEn 用专业英文。',
        'videoPrompt 按 beats 换行：第 1 行参考约束，随后每段一行 0-3s｜全景｜推镜：动作（台词：……），尾行默认写「无 BGM，保留音效：……」。英文写 No BGM, keep SFX: ...。',
        '若全局指令更换场景或画风，必须替换或删除所有镜头里冲突的旧场景词/旧画风词，例如去掉「日系赛璐璐」「雨夜」，绝不把新旧冲突词拼接在一起。',
        'imagePrompt / imagePromptEn 必须是干净的静态首帧画面描述，不要输出 --ar 16:9。',
        '默认不要 BGM / 背景音乐 / 配乐，仅保留环境音、拟音、动作音效。只有修改指令明确要求加 BGM/配乐时才写 BGM。',
        '必须保留人物/画风参考，以及精确台词：谁说话 + 带引号原话 + 口型提示。无台词则写无台词，仅环境音。',
        '语速硬约束：若某镜有台词，durationSec 必须满足 >= ceil(台词字数 / 3.5) + 1。含台词节拍优先分配足够秒数；切画面放到后段无台词缓冲。',
        '有台词的节拍必须写防抢跑约束：中文「说话段保持镜头对准说话人，完整说完本段台词后再切画面」，英文「Keep camera on the speaker until the line finishes before cutting」。后续无台词切镜段必须明确标出无台词。',
        input.idea.sceneLabel !== undefined
          ? '已提供场景参考图，中英文 Prompt 必须写：场景严格参考场景参考图中的空间布局与光影 / Scene strictly follows the scene reference image layout and lighting。'
          : '未提供场景参考图时不要写场景参考图说明。',
        '每张实际启用的参考图都要按连续编号标注 @image N：先人物参考图，再画风参考图，再场景参考图；未上传的参考图不占号。中英文编号必须一致。',
        '禁止空洞套话。保持全片故事连贯，不要改成另一个故事。',
      ].join('\n'),
    },
    {
      role: 'user',
      content: [
        '任务：统一修改全片 / refine-storyboard',
        `修改范围 / scope：${scope}`,
        `点子标题：${input.idea.title}`,
        `视觉风格：${input.idea.visualStyle}`,
        `人物参考：${input.idea.characterLabels?.join('、') || '未提供具体角色名'}`,
        `画风参考：${input.idea.styleLabel || input.idea.visualStyle}`,
        input.idea.sceneLabel !== undefined ? `场景参考：${input.idea.sceneLabel}` : '场景参考：未提供',
        `当前镜头数量：${input.shots.length}`,
        '镜头清单：',
        ...input.shots.map(
          (shot, index) =>
            `#${index} durationSec=${shot.durationSec} scale=${shot.scale} subtitle=${shot.subtitle || '无台词，仅环境音'}`,
        ),
        `当前全部镜头：${JSON.stringify(
          input.shots.map((shot) => ({
            scale: shot.scale,
            cameraMove: shot.cameraMove,
            durationSec: shot.durationSec,
            sceneDescription: shot.sceneDescription,
            subtitle: shot.subtitle,
            audio: shot.audio ?? '',
            beats: shot.beats ?? [],
            imagePrompt: shot.imagePrompt,
            videoPrompt: shot.videoPrompt,
            imagePromptEn: shot.imagePromptEn ?? '',
            videoPromptEn: shot.videoPromptEn ?? '',
          })),
        )}`,
        `修改指令：${input.instruction}`,
      ].join('\n'),
    },
  ]
}

export function applyLocalStoryboardRefine(input: RefineStoryboardInput): RefineStoryboardResult {
  const instruction = input.instruction.trim()
  const scope = normalizeRefineScope(input.scope)
  const shots = input.shots.map((shot, index) => {
    const refined = applyLocalShotRefine({
      idea: {
        ...input.idea,
        prevShotSummary: index > 0 ? input.shots[index - 1]?.sceneDescription : '无',
        nextShotSummary: index < input.shots.length - 1 ? input.shots[index + 1]?.sceneDescription : '无',
      },
      shot,
      instruction,
      scope,
    })
    const paced = scope === 'all' ? applyDialogueAndPacing(refined, instruction, scope) : refined
    return keepPreviewFields(rewriteShotTexts(paced, instruction, scope), shot)
  })
  return {
    shots,
    visualStyle: nextVisualStyle(input.idea.visualStyle, instruction),
  }
}

export function parseRefinedStoryboard(
  raw: string,
  currentShots: Shot[],
  context: RefineShotContext,
  instruction = '',
  scopeValue: unknown = 'all',
): RefineStoryboardResult {
  const scope = normalizeRefineScope(scopeValue)
  let parsed: unknown
  try {
    parsed = parseModelJson(raw)
  } catch (error) {
    if (error instanceof StoryboardParseError) throw error
    throw new StoryboardParseError('全片修改 JSON 无法解析。')
  }
  const root = asRecord(parsed)
  const records = Array.isArray(parsed) ? parsed : Array.isArray(root?.shots) ? root.shots : null
  if (!records) throw new StoryboardParseError('全片修改结果缺少 shots 数组。')
  if (records.length !== currentShots.length) {
    throw new StoryboardParseError(`全片修改必须返回 ${currentShots.length} 个镜头，实际得到 ${records.length} 个。`)
  }
  const shots = records.map((item, index) => {
    const current = currentShots[index]
    const refined = parseRefinedShot(JSON.stringify(item), current, context, instruction, scope)
    return keepPreviewFields(rewriteShotTexts(refined, instruction, scope), current)
  })
  const llmStyle = typeof root?.visualStyle === 'string' ? root.visualStyle : undefined
  return {
    shots,
    visualStyle: nextVisualStyle(context.visualStyle, instruction, llmStyle),
  }
}
