import type { CameraMove, Idea, IdeaTag, NewIdeaForm, Shot, ShotScale, StyleTemplate } from '../types/storyboard'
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

function pickTemplates(form: NewIdeaForm) {
  const styleHint = form.visualStyle || 'cinematic'
  const tagHint = form.tags.join(', ') || 'short video'
  const isAcg = form.tags.includes('ACG')
  const isMv = form.tags.includes('MV')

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
      image: `establishing shot, ${look}, ${styleHint}, ${tagHint}, high detail, dramatic lighting --ar 16:9`,
      video: `slow cinematic reveal, gentle camera move, atmospheric intro, 24fps`,
      sub: `「${form.title}」— 开场`,
    },
    {
      scene: `情节推进：主体与环境发生互动，强调材质、光影与空间层次。（本地模拟生成 · 示例）`,
      image: `medium shot, ${look}, ${styleHint}, interaction beat, rich textures --ar 16:9`,
      video: `tracking or pan move, focus pull, story beat progression`,
      sub: '情绪递进 · 第二幕',
    },
    {
      scene: `细节特写：关键道具、表情或卖点被放大，对比度略拉高。（本地模拟生成 · 示例）`,
      image: `close-up detail, ${look}, ${styleHint}, shallow depth of field, accent highlight --ar 16:9`,
      video: `static or micro push-in, emphasis on hero detail, beat hold`,
      sub: '抓住观众注意力的瞬间',
    },
    {
      scene: `高潮画面：动作、情感或品牌信息集中释放，可加入粒子或光效。（本地模拟生成 · 示例）`,
      image: `dynamic hero frame, ${look}, ${styleHint}, particles or light streaks, epic composition --ar 16:9`,
      video: `faster motion, orbit or push, sync to imagined chorus or downbeat`,
      sub: '高潮 · 核心信息点',
    },
    {
      scene: `收束转场：从高潮回落至平静，引导观众情绪落地。（本地模拟生成 · 示例）`,
      image: `wide calm frame, ${look}, ${styleHint}, soft gradient sky or minimal backdrop --ar 16:9`,
      video: `pull back or drift, decelerate motion, breathing room`,
      sub: '余韵 · 过渡',
    },
    {
      scene: `落版：标题、口号或演职表安全区，保持平台可读性。（本地模拟生成 · 示例）`,
      image: `end card typography, ${look}, ${styleHint}, clean layout, brand lockup --ar 16:9`,
      video: `hold end slate 2s, subtle fade, safe margins for social crop`,
      sub: '【完 · 可替换为真实文案】',
    },
  ]
}

export function generateShotsFromForm(form: NewIdeaForm, styleTemplate?: StyleTemplate): Shot[] {
  const count = 4 + Math.floor(Math.random() * 3)
  const durations = distributeDurations(form.targetDurationSec, count)
  const templates = pickTemplates(form)

  return Array.from({ length: count }, (_, i) => {
    const template = templates[Math.min(i, templates.length - 1)]
    const recommended = styleTemplate?.recommendedShots[i % (styleTemplate.recommendedShots.length || 1)]
    const imagePrompt = styleTemplate
      ? applyTemplateKeywords(template.image, styleTemplate.imagePromptKeywords)
      : template.image
    const videoPrompt = styleTemplate
      ? applyTemplateKeywords(template.video, styleTemplate.videoPromptKeywords)
      : template.video
    return {
      id: uid(),
      order: i,
      scale: recommended?.scale ?? scales[i % scales.length],
      cameraMove: recommended?.cameraMove ?? moves[i % moves.length],
      durationSec: durations[i],
      sceneDescription: template.scene,
      imagePrompt,
      videoPrompt,
      subtitle: template.sub,
    }
  })
}

export function createIdeaFromForm(form: NewIdeaForm, styleTemplate?: StyleTemplate): Idea {
  const tags: IdeaTag[] = form.tags.length ? form.tags : ['短视频']
  return createIdeaFromShots(form, generateShotsFromForm({ ...form, tags }, styleTemplate), styleTemplate)
}

export function createIdeaFromShots(form: NewIdeaForm, shots: Shot[], styleTemplate?: StyleTemplate): Idea {
  const tags: IdeaTag[] = form.tags.length ? form.tags : ['短视频']
  return {
    id: uid(),
    title: form.title.trim() || '未命名点子',
    tags,
    visualStyle: form.visualStyle.trim() || styleTemplate?.visualStyle || '电影感写实',
    targetDurationSec: form.targetDurationSec,
    shots: shots.map((shot, index) => ({ ...shot, order: index })),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    isExample: false,
    templateId: styleTemplate?.id,
    templateName: styleTemplate?.name,
    appliedTemplateKeywords: styleTemplate
      ? { image: styleTemplate.imagePromptKeywords, video: styleTemplate.videoPromptKeywords }
      : undefined,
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

export function createBlankShot(order: number, styleTemplate?: StyleTemplate): Shot {
  const recommended = styleTemplate?.recommendedShots[order % (styleTemplate.recommendedShots.length || 1)]
  const imagePrompt = 'new shot, cinematic, detailed subject, dramatic lighting --ar 16:9'
  const videoPrompt = 'static shot, gentle ambient motion, 24fps'
  return {
    id: uid(),
    order,
    scale: recommended?.scale ?? '中景',
    cameraMove: recommended?.cameraMove ?? '固定',
    durationSec: 5,
    sceneDescription: '新镜头画面描述…',
    imagePrompt: styleTemplate ? applyTemplateKeywords(imagePrompt, styleTemplate.imagePromptKeywords) : imagePrompt,
    videoPrompt: styleTemplate ? applyTemplateKeywords(videoPrompt, styleTemplate.videoPromptKeywords) : videoPrompt,
    subtitle: '',
    audio: '',
  }
}
