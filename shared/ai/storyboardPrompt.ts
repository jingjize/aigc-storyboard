import type { CameraMove, IdeaTag, ShotScale, StoryboardPlan, StyleTemplate } from '../../src/types/storyboard'
import { CAMERA_MOVES, SHOT_SCALES } from './types'

export interface StoryboardPromptInput {
  title: string
  tags: IdeaTag[]
  visualStyle: string
  targetDurationSec: number
  concept?: string
  shotCount?: number
  characterNotes?: string
  styleNotes?: string
  plan?: StoryboardPlan
  template?: Pick<
    StyleTemplate,
    'name' | 'visualStyle' | 'description' | 'imagePromptKeywords' | 'videoPromptKeywords' | 'recommendedShots'
  >
  characterLabels?: string[]
  styleLabel?: string
}

export function suggestShotCount(targetDurationSec: number): number {
  if (targetDurationSec <= 20) return 4
  if (targetDurationSec <= 45) return 5
  if (targetDurationSec <= 90) return 6
  return 7
}

export function buildStoryboardMessages(input: StoryboardPromptInput): Array<{ role: 'system' | 'user'; content: string }> {
  const shotCount =
    typeof input.shotCount === 'number' && input.shotCount > 0
      ? Math.max(3, Math.min(12, Math.round(input.shotCount)))
      : input.plan?.shotCount || suggestShotCount(input.targetDurationSec)
  const planBlock = input.plan?.shots?.length
    ? [
        '已确认的逐镜规划大纲，必须按此数量与节奏生成，不要擅自增减镜头：',
        ...input.plan.shots.map(
          (shot) =>
            `${shot.index}. ${shot.stage} / ${shot.durationSec}s / 画面：${shot.visual} / 台词意图：${shot.dialogueIntent}`,
        ),
      ].join('\n')
    : '未提供逐镜大纲，请按目标时长与镜头数自行规划。'
  const referenceBlock = [
    input.characterLabels?.length
      ? `人物参考角色：${input.characterLabels.join('、')}。每个镜头都要写：人物外观严格参考人物参考图（${input.characterLabels.join('、')}）。`
      : '当前未提供具体角色名，每个镜头仍要写：人物外观严格参考人物参考图，保持角色外形前后一致。',
    input.styleLabel
      ? `画风参考：${input.styleLabel}。每个镜头都要写：画面风格与色调严格参考画风参考图（${input.styleLabel}）。`
      : `画风参考跟随视觉风格「${input.visualStyle}」。每个镜头都要写：画面风格与色调严格参考画风参考图。`,
  ].join('\n')
  const templateBlock = input.template
    ? [
        `风格模板：${input.template.name}`,
        `模板说明：${input.template.description}`,
        `模板视觉：${input.template.visualStyle}`,
        `生图关键词：${input.template.imagePromptKeywords}`,
        `生视频关键词：${input.template.videoPromptKeywords}`,
        `推荐镜头：${input.template.recommendedShots
          .map((shot, index) => `${index + 1}.${shot.scale}/${shot.cameraMove}`)
          .join('，')}`,
      ].join('\n')
    : '未指定风格模板，请根据视觉风格自行把握镜头语言。'

  return [
    {
      role: 'system',
      content: [
        '你是专业分镜导演，负责把创作者的点子写成可执行的中文分镜脚本。',
        '只输出 JSON，不要解释，不要 Markdown 标题。',
        'JSON 结构必须是：{"shots":[...]}。',
        '每个镜头必须包含字段：scale, cameraMove, durationSec, sceneDescription, subtitle, audio, imagePrompt, videoPrompt, imagePromptEn, videoPromptEn。',
        `scale 只能是：${SHOT_SCALES.join('、')}。`,
        `cameraMove 只能是：${CAMERA_MOVES.join('、')}。`,
        'sceneDescription、subtitle、audio、imagePrompt、videoPrompt 使用简体中文。imagePrompt 末尾保留 --ar 16:9。',
        'imagePromptEn、videoPromptEn 使用专业英文生图/生视频提示词，imagePromptEn 末尾保留 --ar 16:9。',
        '每个镜头的中英文 image/video Prompt 都必须写明人物外观一致性参考和画面风格参考。',
        '若已提供人物参考图或角色名，必须点名引用，例如：人物外观严格参考人物参考图（女主）。英文对应写 character appearance strictly follows the character reference image。',
        '若已提供画风参考图，必须写明：画面风格与色调严格参考画风参考图。英文对应写 visual style and color tone strictly follow the style reference image。',
        '未提供参考图时，也要写：人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图。',
        '每个镜头的中英文 videoPrompt 必须按该镜头 durationSec 拆成逐段时间轴动作脚本，覆盖 0s 到 durationSec。',
        '时间轴格式固定为：0-2s: 主体动作、表情/细节与运镜; 2-4s: ...; 4-6s: ...。不要只写笼统一句话。',
        'subtitle 与中英文 videoPrompt 中的台词必须精确，不能含糊概括。有人说话时必须写明：谁说话 + 精确原话（带引号）+ 对应时间段与语气/口型提示。',
        '台词示例：2-5s: 女主微抬头看向镜头，轻声说“如果记忆也会下雨，我想它永远不会停。”，口型与台词同步。英文版保留同一句精确原话与时间段。',
        '没有台词的纯画面镜头必须明确标注：无台词，仅环境音。英文版写 no dialogue, ambient sound only。',
        `必须恰好生成 ${shotCount} 个镜头，所有镜头 durationSec 之和必须等于 ${input.targetDurationSec}。`,
      ].join('\n'),
    },
    {
      role: 'user',
      content: [
        `点子标题：${input.title}`,
        `创意想法 / 故事梗概：${input.concept || input.title}`,
        `核心概念 / 视觉风格：${input.visualStyle}`,
        `类型标签：${input.tags.join('、') || '短视频'}`,
        `目标时长：${input.targetDurationSec} 秒`,
        `期望分镜数量：${shotCount}`,
        `人物备注：${input.characterNotes || '无'}`,
        `画风备注：${input.styleNotes || '无'}`,
        templateBlock,
        referenceBlock,
        planBlock,
        '请生成完整分镜 JSON。',
      ].join('\n'),
    },
  ]
}

export function fallbackScale(index: number, recommended?: { scale: ShotScale; cameraMove: CameraMove }): ShotScale {
  return recommended?.scale ?? SHOT_SCALES[index % SHOT_SCALES.length]
}

export function fallbackMove(index: number, recommended?: { scale: ShotScale; cameraMove: CameraMove }): CameraMove {
  return recommended?.cameraMove ?? CAMERA_MOVES[index % CAMERA_MOVES.length]
}
