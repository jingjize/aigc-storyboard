import type { CameraMove, CharacterRef, Idea, IdeaTag, NewIdeaForm, Shot, ShotScale, StyleTemplate } from '../types/storyboard'
import { characterCastLabels, normalizeCharacterCast } from '../../shared/ai/characterCast'
import { enrichShotPrompts } from '../../shared/ai/promptCanon'
import { applyTemplateKeywords } from './templates'

const scales: ShotScale[] = ['远景', '中景', '特写', '全景', '近景', '远景']
const moves: CameraMove[] = ['推镜', '摇镜', '固定', '环绕', '跟镜', '拉镜']

function uid(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

function distributeDurations(total: number, count: number): number[] {
  const safeTotal = Math.max(count, total)
  const base = Math.floor(safeTotal / count)
  const rest = safeTotal - base * count
  return Array.from({ length: count }, (_, i) => base + (i < rest ? 1 : 0))
}

function speakerName(form: NewIdeaForm): string {
  return characterCastLabels(form.characterRefs)[0] || '角色'
}

function boundCharacterRefs(form: NewIdeaForm): CharacterRef[] | undefined {
  const refs = normalizeCharacterCast(form.characterRefs)
  return refs.length ? refs : undefined
}

function pickTemplates(form: NewIdeaForm) {
  const styleHint = form.visualStyle || 'cinematic'
  const tagHint = form.tags.join(', ') || 'short video'
  const isAcg = form.tags.includes('ACG')
  const isMv = form.tags.includes('MV')
  const speaker = speakerName(form)

  const subject = isAcg ? '角色与情绪' : isMv ? '节奏与舞台' : '产品与卖点'
  const look = form.visualStyle
    ? form.visualStyle
    : isAcg
      ? 'anime cel-shaded'
      : isMv
        ? 'music video, neon contrast'
        : 'premium commercial, clean studio'

  return [
    {
      scene: `开场建立镜头：用「${form.visualStyle}」交代世界观，突出${subject}，氛围克制留白。（本地模拟生成 · 示例）`,
      image: `开场建立镜头，${look}，${styleHint}，${tagHint}，高细节，戏剧光 --ar 16:9`,
      video: `缓慢揭示世界观，镜头轻移，气氛克制，24fps`,
      sub: `1-3s: 旁白沉稳说“${form.title}”，口型与台词同步`,
    },
    {
      scene: `情节推进：主体与环境发生互动，强调材质、光影与空间层次。（本地模拟生成 · 示例）`,
      image: `中景，${look}，${styleHint}，互动推进，材质丰富 --ar 16:9`,
      video: `跟移或摇镜，焦点转换，情节继续推进`,
      sub: `2-4s: ${speaker}轻声说“再往前一步，事情就不一样了。”，口型与台词同步`,
    },
    {
      scene: `细节特写：关键道具、表情或卖点被放大，对比度略拉高。（本地模拟生成 · 示例）`,
      image: `细节特写，${look}，${styleHint}，浅景深，重点高光 --ar 16:9`,
      video: `固定或微推，强调关键细节并停顿`,
      sub: `1-3s: ${speaker}低声说“就是现在。”，口型与台词同步`,
    },
    {
      scene: `高潮画面：动作、情感或品牌信息集中释放，可加入粒子或光效。（本地模拟生成 · 示例）`,
      image: `高潮主画面，${look}，${styleHint}，粒子或光轨，史诗构图 --ar 16:9`,
      video: `动作加快，环绕或推进，对齐情绪高点`,
      sub: `2-5s: ${speaker}提高声音说“我不会再退回去。”，口型与台词同步`,
    },
    {
      scene: `收束转场：从高潮回落至平静，引导观众情绪落地。（本地模拟生成 · 示例）`,
      image: `平静全景，${look}，${styleHint}，柔和渐变或极简背景 --ar 16:9`,
      video: `拉远或缓移，动作减速，留出呼吸感`,
      sub: '1-3s: 无台词，仅环境音',
    },
    {
      scene: `落版：标题、口号或演职表安全区，保持平台可读性。（本地模拟生成 · 示例）`,
      image: `落版字幕，${look}，${styleHint}，干净排版，品牌锁定 --ar 16:9`,
      video: `落版停留，轻微淡出，保留平台安全边`,
      sub: '1-3s: 无台词，仅环境音',
    },
  ]
}

export function generateShotsFromForm(form: NewIdeaForm, styleTemplate?: StyleTemplate): Shot[] {
  const plannedCount = form.shotCount ?? form.plan?.shotCount
  const count =
    typeof plannedCount === 'number' && plannedCount > 0
      ? Math.max(1, Math.min(12, Math.round(plannedCount)))
      : 4 + Math.floor(Math.random() * 3)
  const plannedDurations = form.plan?.shots.map((shot) => shot.durationSec)
  const durations =
    plannedDurations && plannedDurations.length === count && plannedDurations.reduce((sum, item) => sum + item, 0) === form.targetDurationSec
      ? plannedDurations
      : distributeDurations(form.targetDurationSec, count)
  const templates = pickTemplates(form)
  const concept = form.concept?.trim()

  return Array.from({ length: count }, (_, i) => {
    const template = templates[Math.min(i, templates.length - 1)]
    const planShot = form.plan?.shots[i]
    const recommended = styleTemplate?.recommendedShots[i % (styleTemplate.recommendedShots.length || 1)]
    const imagePrompt = styleTemplate
      ? applyTemplateKeywords(template.image, styleTemplate.imagePromptKeywords)
      : template.image
    const sceneDescription = planShot?.visual
      ? `${planShot.stage}：${planShot.visual}`
      : concept
        ? `${template.scene} 围绕「${concept}」展开。`
        : template.scene
    const subtitle = planShot?.dialogueIntent
      ? /无台词/.test(planShot.dialogueIntent)
        ? '0-3s: 无台词，仅环境音'
        : planShot.dialogueIntent
      : template.sub
    const durationSec = durations[i]
    const scale = recommended?.scale ?? scales[i % scales.length]
    const cameraMove = recommended?.cameraMove ?? moves[i % moves.length]
    const scene = sceneDescription.replace(/（.*?）/g, '').trim()
    const beats =
      durationSec <= 1
        ? [
            {
              id: `${uid()}-b1`,
              startSec: 0,
              endSec: 1,
              shotType: scale,
              cameraMove,
              action: `${scene}，一次交代清楚空间与人物动作。`,
              dialogue: /无台词/.test(subtitle) ? '无台词，仅环境音' : subtitle,
            },
          ]
        : durationSec >= 6
        ? [
            {
              id: `${uid()}-b1`,
              startSec: 0,
              endSec: Math.max(1, Math.round(durationSec / 3)),
              shotType: scale,
              cameraMove,
              action: `${scene}，先交代空间与人物位置。`,
              dialogue: /无台词/.test(subtitle) ? '无台词，仅环境音' : undefined,
            },
            {
              id: `${uid()}-b2`,
              startSec: Math.max(1, Math.round(durationSec / 3)),
              endSec: Math.max(2, Math.round((durationSec * 2) / 3)),
              shotType: scale === '特写' ? '近景' : '特写',
              cameraMove: cameraMove === '固定' ? '推镜' : '跟拍',
              action: `${scene}，动作推进到表情或关键道具。`,
              dialogue: /无台词/.test(subtitle) ? undefined : subtitle,
            },
            {
              id: `${uid()}-b3`,
              startSec: Math.max(2, Math.round((durationSec * 2) / 3)),
              endSec: durationSec,
              shotType: '中景',
              cameraMove: '固定',
              action: `${scene}，动作落到可剪辑的结束构图。`,
            },
          ]
        : [
            {
              id: `${uid()}-b1`,
              startSec: 0,
              endSec: Math.max(1, Math.floor(durationSec / 2)),
              shotType: scale,
              cameraMove,
              action: `${scene}，先交代空间与人物位置。`,
              dialogue: /无台词/.test(subtitle) ? '无台词，仅环境音' : subtitle,
            },
            {
              id: `${uid()}-b2`,
              startSec: Math.max(1, Math.floor(durationSec / 2)),
              endSec: durationSec,
              shotType: scale === '特写' ? '近景' : '特写',
              cameraMove: '固定',
              action: `${scene}，动作落到可剪辑的结束构图。`,
            },
          ]
    const enriched = enrichShotPrompts(
      {
        id: uid(),
        order: i,
        scale,
        cameraMove,
        durationSec,
        sceneDescription,
        imagePrompt,
        videoPrompt: '',
        imagePromptEn: '',
        videoPromptEn: '',
        subtitle,
        audio: i % 2 === 0 ? '环境底噪与衣料摩擦声' : '脚步与空间混响',
        beats,
      },
      {
        visualStyle: form.visualStyle,
        characterLabels: characterCastLabels(form.characterRefs),
        allowBgm: /BGM|背景音乐|配乐/.test(`${form.concept || ''} ${form.title}`),
      },
    )
    if (!styleTemplate) return enriched
    return {
      ...enriched,
      imagePrompt: applyTemplateKeywords(enriched.imagePrompt, styleTemplate.imagePromptKeywords),
      videoPrompt: applyTemplateKeywords(enriched.videoPrompt, styleTemplate.videoPromptKeywords),
      imagePromptEn: enriched.imagePromptEn
        ? applyTemplateKeywords(enriched.imagePromptEn, styleTemplate.imagePromptKeywords)
        : enriched.imagePromptEn,
      videoPromptEn: enriched.videoPromptEn
        ? applyTemplateKeywords(enriched.videoPromptEn, styleTemplate.videoPromptKeywords)
        : enriched.videoPromptEn,
    }
  })
}

export function createIdeaFromForm(form: NewIdeaForm, styleTemplate?: StyleTemplate): Idea {
  const tags: IdeaTag[] = form.tags.length ? form.tags : ['短视频']
  return createIdeaFromShots(form, generateShotsFromForm({ ...form, tags }, styleTemplate), styleTemplate)
}

export function createIdeaFromShots(form: NewIdeaForm, shots: Shot[], styleTemplate?: StyleTemplate): Idea {
  const tags: IdeaTag[] = form.tags.length ? form.tags : ['短视频']
  const characterRefs = boundCharacterRefs(form)
  const characterLabels = characterCastLabels(characterRefs)
  return {
    id: uid(),
    title: form.title.trim() || form.plan?.title?.trim() || form.concept?.trim().slice(0, 18) || '未命名点子',
    tags,
    visualStyle: form.visualStyle.trim() || styleTemplate?.visualStyle || '电影感写实',
    targetDurationSec: form.targetDurationSec,
    shots: shots.map((shot, index) =>
      enrichShotPrompts(
        { ...shot, order: index },
        {
          visualStyle: form.visualStyle.trim() || styleTemplate?.visualStyle,
          characterLabels,
          allowBgm: /BGM|背景音乐|配乐/.test(`${form.concept || ''} ${form.title}`),
        },
      ),
    ),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    isExample: false,
    templateId: styleTemplate?.id,
    templateName: styleTemplate?.name,
    appliedTemplateKeywords: styleTemplate
      ? { image: styleTemplate.imagePromptKeywords, video: styleTemplate.videoPromptKeywords }
      : undefined,
    characterRefs,
    characterRefImage: characterRefs?.[0]?.imageUrl,
    attachReferenceImages: characterRefs?.length ? true : undefined,
  }
}

export function reorderShots(shots: Shot[]): Shot[] {
  return shots
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((shot, index) => ({ ...shot, order: index }))
}

export function totalDuration(shots: Shot[]): number {
  return shots.reduce((sum, shot) => sum + shot.durationSec, 0)
}

export function createBlankShot(
  order: number,
  styleTemplate?: StyleTemplate,
  references?: { characterLabels?: string[]; styleLabel?: string; sceneLabel?: string; visualStyle?: string },
): Shot {
  const recommended = styleTemplate?.recommendedShots[order % (styleTemplate.recommendedShots.length || 1)]
  const imagePrompt = '新镜头，电影感，主体清晰，戏剧光 --ar 16:9'
  const enriched = enrichShotPrompts(
    {
      id: uid(),
      order,
      scale: recommended?.scale ?? '中景',
      cameraMove: recommended?.cameraMove ?? '固定',
      durationSec: 5,
      sceneDescription: '新镜头画面描述…',
      imagePrompt,
      videoPrompt: '',
      imagePromptEn: '',
      videoPromptEn: '',
      subtitle: '0-5s: 无台词，仅环境音',
      audio: '',
      beats: [
        {
          id: `${uid()}-b1`,
          startSec: 0,
          endSec: 2,
          shotType: recommended?.scale ?? '中景',
          cameraMove: recommended?.cameraMove ?? '固定',
          action: '新镜头先交代空间与主体位置。',
          dialogue: '无台词，仅环境音',
        },
        {
          id: `${uid()}-b2`,
          startSec: 2,
          endSec: 5,
          shotType: '近景',
          cameraMove: '推镜',
          action: '镜头靠近主体，停在可继续编辑的结束构图。',
        },
      ],
    },
    {
      visualStyle: references?.visualStyle || styleTemplate?.visualStyle,
      characterLabels: references?.characterLabels,
      styleLabel: references?.styleLabel,
      sceneLabel: references?.sceneLabel,
    },
  )
  if (!styleTemplate) return enriched
  return {
    ...enriched,
    imagePrompt: applyTemplateKeywords(enriched.imagePrompt, styleTemplate.imagePromptKeywords),
    videoPrompt: applyTemplateKeywords(enriched.videoPrompt, styleTemplate.videoPromptKeywords),
    imagePromptEn: enriched.imagePromptEn
      ? applyTemplateKeywords(enriched.imagePromptEn, styleTemplate.imagePromptKeywords)
      : enriched.imagePromptEn,
    videoPromptEn: enriched.videoPromptEn
      ? applyTemplateKeywords(enriched.videoPromptEn, styleTemplate.videoPromptKeywords)
      : enriched.videoPromptEn,
  }
}
