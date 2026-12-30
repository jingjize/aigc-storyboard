import type { CameraMove, IdeaTag, ShotScale, StoryboardPlan, StyleTemplate } from '../../src/types/storyboard'
import { ANTI_RUSH_EN, ANTI_RUSH_ZH, planShotDialogue } from './dialoguePacing'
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
  sceneLabel?: string
  characterRefCount?: number
  styleRefEnabled?: boolean
  sceneRefEnabled?: boolean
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
      ? Math.max(1, Math.min(12, Math.round(input.shotCount)))
      : input.plan?.shotCount || suggestShotCount(input.targetDurationSec)
  const planBlock = input.plan?.shots?.length
    ? [
        '已确认的逐镜规划大纲，必须按此数量、时长与台词生成，不要擅自增减镜头，不要缩短用户确认的秒数，不要改写用户确认的原话：',
        ...input.plan.shots.map(
          (shot) =>
            `${shot.index}. ${shot.stage} / ${shot.durationSec}s / 画面：${shot.visual} / 台词：${planShotDialogue(shot)}`,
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
    input.sceneLabel !== undefined
      ? `已提供场景参考图${input.sceneLabel && input.sceneLabel !== '场景' ? `，场景说明：${input.sceneLabel}` : ''}。每个镜头都要写：场景严格参考场景参考图中的空间布局与光影。英文对应写 Scene strictly follows the scene reference image layout and lighting。`
      : '当前未提供场景参考图，不要写场景参考图相关说明。',
    '每张实际启用的参考图都要按连续编号标注 @image N：先人物参考图，再画风参考图，再场景参考图；未上传的参考图不占号。中英文编号必须一致。',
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
        'JSON 字符串里的中文对话使用中文全角引号 “”，不要写未转义的英文双引号。',
        'JSON 结构必须是：{"shots":[...]}。',
        '每个镜头必须包含字段：scale, cameraMove, durationSec, sceneDescription, subtitle, audio, beats, imagePrompt, videoPrompt, imagePromptEn, videoPromptEn。',
        `scale 只能是：${SHOT_SCALES.join('、')}。`,
        `cameraMove 只能是：${CAMERA_MOVES.join('、')}。`,
        'beats 是该镜头内部的时间段节拍数组。每个 beat 必须包含：id, startSec, endSec, shotType, cameraMove, action, dialogue。',
        '一个 6-8 秒镜头应自然拆成 2-3 段，每段使用不同景别或运镜，并写具体画面动作。shotType 可用 全景/中景/近景/特写/俯拍/过肩；cameraMove 可用 固定/推镜/拉镜/摇镜/移镜/跟拍/环绕/切镜/静止。',
        'scale 与 cameraMove 必须与第一段 beat 保持一致。',
        'sceneDescription、subtitle、audio、imagePrompt、videoPrompt、beats.action、beats.dialogue 使用简体中文。imagePrompt 末尾保留 --ar 16:9。',
        'imagePromptEn、videoPromptEn 使用专业英文生图/生视频提示词，imagePromptEn 末尾保留 --ar 16:9。',
        '每个镜头的中英文 image/video Prompt 都必须写明人物外观一致性参考和画面风格参考。',
        '若已提供人物参考图或角色名，必须点名引用，例如：人物外观严格参考人物参考图（女主）。英文对应写 character appearance strictly follows the character reference image。',
        '若已提供画风参考图，必须写明：画面风格与色调严格参考画风参考图。英文对应写 visual style and color tone strictly follow the style reference image。',
        '未提供参考图时，也要写：人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图。',
        'videoPrompt / videoPromptEn 必须按 beats 换行书写，可直接复制进视频模型：',
        '第 1 行写人物参考与画风参考；随后每段一行：0-3s｜全景｜推镜：具体动作（台词：……）；尾行默认写「无 BGM，保留音效：具体环境音/拟音/动作音效」。英文尾行写 No BGM, keep SFX: ...。',
        '默认不要 BGM / 背景音乐 / 配乐，仅保留环境音、拟音、动作音效等具体音效。只有当用户在点子描述、人物备注或画风备注中明确提出要加 BGM/配乐时，才允许写 BGM。',
        '禁止空洞套话，例如“按镜头时长完成动作与运镜”“主体进入画面并建立动作起点”“主体推进核心动作”“主体完成收束动作”。',
        'subtitle 与中英文 videoPrompt 中的台词必须精确，不能含糊概括。有人说话时必须写明：谁说话 + 精确原话（带引号）+ 语气/口型提示。',
        '台词示例：女主微抬头看向镜头，轻声说“如果记忆也会下雨，我想它永远不会停。”，口型与台词同步。英文版保留同一句精确原话。',
        '没有台词的纯画面镜头必须明确标注：无台词，仅环境音。英文版写 no dialogue, ambient sound only。',
        '若提供了已确认规划，必须严格锁定每镜 durationSec 与非空 dialogue/台词，不得缩减时长或篡改原话。',
        `有台词的节拍必须写防抢跑约束：中文「${ANTI_RUSH_ZH}」，英文「${ANTI_RUSH_EN}」。后续无台词切镜段必须明确标出无台词。`,
        '拆分多节拍时，含台词的节拍优先分配足够说完台词的秒数；若总时长足够，把切镜/环视放到后面的无台词段。',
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
