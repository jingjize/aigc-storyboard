import type { CameraMove, IdeaTag, ShotScale, StyleTemplate } from '../../src/types/storyboard'
import { CAMERA_MOVES, SHOT_SCALES } from './types'

export interface StoryboardPromptInput {
  title: string
  tags: IdeaTag[]
  visualStyle: string
  targetDurationSec: number
  template?: Pick<
    StyleTemplate,
    'name' | 'visualStyle' | 'description' | 'imagePromptKeywords' | 'videoPromptKeywords' | 'recommendedShots'
  >
}

export function suggestShotCount(targetDurationSec: number): number {
  if (targetDurationSec <= 20) return 4
  if (targetDurationSec <= 45) return 5
  if (targetDurationSec <= 90) return 6
  return 7
}

export function buildStoryboardMessages(input: StoryboardPromptInput): Array<{ role: 'system' | 'user'; content: string }> {
  const shotCount = suggestShotCount(input.targetDurationSec)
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
        '每个镜头必须包含字段：scale, cameraMove, durationSec, sceneDescription, subtitle, audio, imagePrompt, videoPrompt。',
        `scale 只能是：${SHOT_SCALES.join('、')}。`,
        `cameraMove 只能是：${CAMERA_MOVES.join('、')}。`,
        'sceneDescription、subtitle、audio 使用简体中文。',
        'imagePrompt、videoPrompt 使用英文关键词，并在 imagePrompt 末尾保留 --ar 16:9。',
        '所有镜头 durationSec 之和应接近目标时长。',
      ].join('\n'),
    },
    {
      role: 'user',
      content: [
        `点子标题：${input.title}`,
        `核心概念 / 视觉风格：${input.visualStyle}`,
        `类型标签：${input.tags.join('、') || '短视频'}`,
        `目标时长：${input.targetDurationSec} 秒`,
        `建议镜头数：${shotCount}（允许 4 到 8 镜）`,
        templateBlock,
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
