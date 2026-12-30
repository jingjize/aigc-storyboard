import type { IdeaTag, StoryboardPlan, StoryboardPlanShot, StoryboardStage } from '../../src/types/storyboard'
import { analyzeDialoguePacing, planShotDialogue } from './dialoguePacing'
import { parseModelJson, StoryboardParseError } from './jsonExtract'
import { suggestShotCount } from './storyboardPrompt'

const STAGES: StoryboardStage[] = ['开场', '铺垫', '转折', '高潮', '收尾']

export interface PlanStoryboardInput {
  concept: string
  title?: string
  tags?: IdeaTag[]
  visualStyle?: string
  targetDurationSec?: number
  shotCount?: number
  characterNotes?: string
  characterLabels?: string[]
  styleNotes?: string
  sceneLabel?: string
}

function clampShotCount(value: number | undefined, duration: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.max(1, Math.min(12, Math.round(value)))
  }
  return Math.max(1, Math.min(12, suggestShotCount(duration)))
}

function distributeDurations(total: number, count: number): number[] {
  const safeTotal = Math.max(count, total)
  const base = Math.floor(safeTotal / count)
  const rest = safeTotal - base * count
  return Array.from({ length: count }, (_, i) => base + (i < rest ? 1 : 0))
}

function stageForIndex(index: number, count: number): StoryboardStage {
  if (index === 0) return '开场'
  if (index === count - 1) return '收尾'
  if (index === count - 2 && count >= 4) return '高潮'
  if (index === 1) return '铺垫'
  return '转折'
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

export function normalizePlanInput(input: Partial<PlanStoryboardInput> & { ideaPrompt?: string }): PlanStoryboardInput {
  const concept = (input.concept || input.ideaPrompt || '').trim()
  const targetDurationSec =
    typeof input.targetDurationSec === 'number' && input.targetDurationSec > 0 ? Math.max(1, Math.round(input.targetDurationSec)) : 30
  return {
    concept,
    title: input.title?.trim() || undefined,
    tags: input.tags,
    visualStyle: input.visualStyle?.trim() || '电影感写实',
    targetDurationSec,
    shotCount: clampShotCount(input.shotCount, targetDurationSec),
    characterNotes: input.characterNotes?.trim() || undefined,
    characterLabels: Array.isArray(input.characterLabels)
      ? input.characterLabels.map((item) => item.trim()).filter(Boolean)
      : undefined,
    styleNotes: input.styleNotes?.trim() || undefined,
    sceneLabel: input.sceneLabel?.trim() || undefined,
  }
}

export function buildLocalStoryboardPlan(raw: Partial<PlanStoryboardInput> & { ideaPrompt?: string }): StoryboardPlan {
  const input = normalizePlanInput(raw)
  const shotCount = input.shotCount ?? 5
  const durations = distributeDurations(input.targetDurationSec ?? 30, shotCount)
  const concept = input.concept || input.title || '未命名创意'
  const title = input.title || concept.slice(0, 18) || '未命名点子'
  const speaker = input.characterLabels?.[0] || '角色'
  const shots: StoryboardPlanShot[] = Array.from({ length: shotCount }, (_, index) => {
    const stage = stageForIndex(index, shotCount)
    const dialogue =
      stage === '开场' || stage === '收尾'
        ? '无台词，仅环境音'
        : `${speaker}轻声说“我们先把这一步走完。”，口型与台词同步`
    const pacing = analyzeDialoguePacing(dialogue, durations[index])
    return {
      index: index + 1,
      stage,
      durationSec: pacing.recommendedDurationSec ? Math.max(durations[index], pacing.recommendedDurationSec) : durations[index],
      visual: `${stage}：围绕「${concept}」展开第 ${index + 1} 镜核心画面与动作${input.sceneLabel ? `，空间与光影贴合「${input.sceneLabel}」` : ''}。`,
      dialogue,
      dialogueIntent: dialogue,
    }
  })
  const targetDurationSec = Math.max(
    input.targetDurationSec ?? 30,
    shots.reduce((sum, shot) => sum + shot.durationSec, 0),
  )
  return {
    title,
    visualStyle: input.visualStyle || '电影感写实',
    shotCount,
    targetDurationSec,
    pacing: `按 ${shotCount} 镜、合计 ${targetDurationSec} 秒推进：开场建立，中段转折，高潮释放，收尾落地。`,
    shots,
  }
}

export function buildPlanStoryboardMessages(input: PlanStoryboardInput): Array<{ role: 'system' | 'user'; content: string }> {
  const normalized = normalizePlanInput(input)
  return [
    {
      role: 'system',
      content: [
        '你是分镜规划导演。只输出 JSON，不要解释。',
        'JSON 字符串里的中文对话使用中文全角引号 “”，不要写未转义的英文双引号。',
        'JSON 结构必须是：{"title","visualStyle","shotCount","targetDurationSec","pacing","shots":[...]}。',
        'shots 每项必须包含：index, stage, durationSec, visual, dialogue, dialogueIntent。',
        `stage 优先使用：${STAGES.join('、')}。`,
        'shotCount 必须等于 shots 数量，durationSec 之和应等于 targetDurationSec。每镜 durationSec 必须 >= 1。',
        'visual 写核心画面与动作概要。dialogue 必须写精确台词（谁说话 + 带引号原话），无台词时明确写「无台词，仅环境音」。dialogueIntent 与 dialogue 保持一致。',
        '语速硬约束：每镜若有台词，必须满足 durationSec >= ceil(台词字数 / 3.5) + 1。中文按字计，英文按词折算；统计时忽略说话人前缀、口型说明和标点。不要把超过当前秒数容量的长台词塞进短镜头。',
        '如果镜头内需要切画面，把说话放在前段，切画面放在后段无台词缓冲，确保说完再切。',
        '默认不要 BGM / 背景音乐 / 配乐。规划里如提到声音，只写环境音、拟音或动作音效；只有用户在创意想法中明确要求 BGM/配乐时才规划配乐。',
        '如果提供了指定角色名，分镜大纲、台词意图和说话人都必须使用这些角色名，不要擅自改名。',
        '如果提供了场景说明或场景参考图，逐镜画面要贴合该空间布局、陈设与光影。',
      ].join('\n'),
    },
    {
      role: 'user',
      content: [
        '任务：分镜规划建议 / plan-storyboard',
        `创意想法：${normalized.concept}`,
        `可选标题：${normalized.title || '请推荐一个标题'}`,
        `类型标签：${(normalized.tags ?? ['短视频']).join('、')}`,
        `视觉风格：${normalized.visualStyle}`,
        `目标总时长：${normalized.targetDurationSec} 秒`,
        `期望分镜数量：${normalized.shotCount}`,
        `指定角色：${normalized.characterLabels?.join('、') || '无'}`,
        `人物备注：${normalized.characterNotes || '无'}`,
        `画风备注：${normalized.styleNotes || '无'}`,
        `场景说明：${normalized.sceneLabel || '无'}`,
        '请给出可执行的分镜规划建议。',
      ].join('\n'),
    },
  ]
}

export function resizeStoryboardPlan(
  plan: StoryboardPlan,
  shotCount: number,
  targetDurationSec: number,
): StoryboardPlan {
  const count = Math.max(1, Math.min(12, Math.round(shotCount) || plan.shotCount || 5))
  const duration = Math.max(count, Math.round(targetDurationSec) || plan.targetDurationSec || 30)
  const durations = distributeDurations(duration, count)
  const shots: StoryboardPlanShot[] = Array.from({ length: count }, (_, index) => {
    const existing = plan.shots[index]
    return {
      index: index + 1,
      stage: existing?.stage || stageForIndex(index, count),
      durationSec: durations[index],
      visual: existing?.visual || `第 ${index + 1} 镜核心画面与动作。`,
      dialogue: planShotDialogue(existing),
      dialogueIntent: planShotDialogue(existing),
    }
  })
  return {
    ...plan,
    shotCount: count,
    targetDurationSec: duration,
    shots,
  }
}

export function parseStoryboardPlan(raw: string, fallback: PlanStoryboardInput): StoryboardPlan {
  let parsed: unknown
  try {
    parsed = parseModelJson(raw)
  } catch (error) {
    if (error instanceof StoryboardParseError) throw error
    throw new StoryboardParseError('分镜规划 JSON 无法解析。')
  }
  const root = asRecord(parsed)
  if (!root) throw new StoryboardParseError('分镜规划 JSON 根节点必须是对象。')
  const local = buildLocalStoryboardPlan(fallback)
  const list = Array.isArray(root.shots) ? root.shots : []
  const shots: StoryboardPlanShot[] = list.flatMap((item, index) => {
    const record = asRecord(item)
    if (!record) return []
    const dialogue =
      pickString(record, ['dialogue', 'dialogueIntent', '台词', '台词意图']) ||
      planShotDialogue(local.shots[index]) ||
      '无台词，仅环境音'
    return [
      {
        index: pickNumber(record, ['index', 'order', '序号']) ?? index + 1,
        stage: pickString(record, ['stage', 'beat', '阶段', '阶段定位']) || local.shots[index]?.stage || '铺垫',
        durationSec: Math.max(1, Math.round(pickNumber(record, ['durationSec', 'duration', '时长']) ?? local.shots[index]?.durationSec ?? 5)),
        visual: pickString(record, ['visual', 'scene', '画面', '核心画面']) || local.shots[index]?.visual || `第 ${index + 1} 镜画面`,
        dialogue,
        dialogueIntent: dialogue,
      },
    ]
  })
  const shotCount = shots.length || local.shotCount
  const summed = shots.reduce((sum, shot) => sum + shot.durationSec, 0)
  const targetDurationSec =
    pickNumber(root, ['targetDurationSec', 'duration', '总时长']) ??
    summed ??
    local.targetDurationSec
  return {
    title: pickString(root, ['title', '标题']) || local.title,
    visualStyle: pickString(root, ['visualStyle', 'style', '风格']) || local.visualStyle,
    shotCount,
    targetDurationSec: Math.max(shotCount, summed, Math.round(targetDurationSec)),
    pacing: pickString(root, ['pacing', 'rhythm', '节奏', '整体节奏']) || local.pacing,
    shots: shots.length ? shots : local.shots,
  }
}
