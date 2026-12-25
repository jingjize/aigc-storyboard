import { MOCK_IDEAS } from '../src/data/mockIdeas'
import { enrichShotPrompts } from '../shared/ai/promptCanon'
import { referenceSlotsFromIdea } from '../shared/ai/referenceImageIndex'
import { createBlankShot, createIdeaFromForm, reorderShots } from '../src/lib/generateStoryboard'
import { toExportJson, toMarkdown } from '../src/lib/exportMarkdown'
import { applyTemplateKeywords, applyTemplateToIdea, findTemplate, listTemplates } from '../src/lib/templates'
import { touchIdea } from '../src/lib/storeNormalize'
import type { CameraMove, CharacterRef, Idea, IdeaTag, NewIdeaForm, SceneRef, Shot, ShotScale, StyleRef, StyleTemplate } from '../src/types/storyboard'
import { readSharedStore, updateSharedStore } from '../shared/sharedStore'

const SCALES: ShotScale[] = ['特写', '近景', '中景', '全景', '远景', '大远景']
const MOVES: CameraMove[] = ['固定', '推镜', '拉镜', '摇镜', '移镜', '跟镜', '环绕', '升降']
const TAGS: IdeaTag[] = ['短视频', 'ACG', 'MV']

function uid(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

function reenrichIdeaShots(idea: Idea): Idea {
  const shots = [...idea.shots].sort((a, b) => a.order - b.order)
  const template = findTemplate(idea.templateId, readSharedStore().customTemplates)
  return {
    ...idea,
    shots: shots.map((shot, index) => {
      const enriched = enrichShotPrompts(shot, {
        visualStyle: idea.visualStyle,
        characterLabels: idea.characterRefs?.map((item) => item.name || item.label),
        styleLabel: idea.styleRef?.label,
        sceneLabel: idea.sceneRef?.imageUrl ? idea.sceneRef.label?.trim() || '场景' : undefined,
        ...referenceSlotsFromIdea(idea, shot, shots[index - 1]),
      })
      if (!template) return enriched
      return {
        ...enriched,
        imagePrompt: applyTemplateKeywords(enriched.imagePrompt, template.imagePromptKeywords, idea.appliedTemplateKeywords?.image),
        videoPrompt: applyTemplateKeywords(enriched.videoPrompt, template.videoPromptKeywords, idea.appliedTemplateKeywords?.video),
        imagePromptEn: enriched.imagePromptEn
          ? applyTemplateKeywords(enriched.imagePromptEn, template.imagePromptKeywords, idea.appliedTemplateKeywords?.image)
          : enriched.imagePromptEn,
        videoPromptEn: enriched.videoPromptEn
          ? applyTemplateKeywords(enriched.videoPromptEn, template.videoPromptKeywords, idea.appliedTemplateKeywords?.video)
          : enriched.videoPromptEn,
      }
    }),
  }
}

function requireIdea(ideaId: string): Idea {
  const idea = readSharedStore().ideas.find((item) => item.id === ideaId)
  if (!idea) throw new Error(`未找到点子：${ideaId}`)
  return idea
}

function summarizeIdea(idea: Idea) {
  return {
    id: idea.id,
    title: idea.title,
    tags: idea.tags,
    visualStyle: idea.visualStyle,
    targetDurationSec: idea.targetDurationSec,
    shotCount: idea.shots.length,
    templateId: idea.templateId ?? null,
    templateName: idea.templateName ?? null,
    isExample: Boolean(idea.isExample),
    updatedAt: idea.updatedAt ?? idea.createdAt,
  }
}

function publicShot(shot: Shot) {
  return {
    id: shot.id,
    order: shot.order,
    scale: shot.scale,
    cameraMove: shot.cameraMove,
    durationSec: shot.durationSec,
    sceneDescription: shot.sceneDescription,
    imagePrompt: shot.imagePrompt,
    videoPrompt: shot.videoPrompt,
    imagePromptEn: shot.imagePromptEn ?? '',
    videoPromptEn: shot.videoPromptEn ?? '',
    subtitle: shot.subtitle,
    audio: shot.audio ?? '',
    beats: shot.beats ?? [],
    hasPreviewImage: Boolean(shot.imageUrl),
    imageSource: shot.imageSource ?? null,
    imageLabel: shot.imageLabel ?? null,
    usePrevShotRef: Boolean(shot.usePrevShotRef),
  }
}

function publicIdea(idea: Idea) {
  return {
    ...summarizeIdea(idea),
    createdAt: idea.createdAt,
    appliedTemplateKeywords: idea.appliedTemplateKeywords ?? null,
    characterRefs: idea.characterRefs ?? [],
    characterRefImage: idea.characterRefImage ?? idea.characterRefs?.[0]?.imageUrl ?? null,
    sceneRef: idea.sceneRef ?? null,
    styleRef: idea.styleRef ?? null,
    attachReferenceImages: idea.attachReferenceImages ?? null,
    shots: reorderShots(idea.shots).map(publicShot),
  }
}

function normalizeIncomingShot(input: Partial<Shot>, order: number, template?: StyleTemplate): Shot {
  const blank = createBlankShot(order, template)
  const scale = input.scale && SCALES.includes(input.scale) ? input.scale : blank.scale
  const cameraMove = input.cameraMove && MOVES.includes(input.cameraMove) ? input.cameraMove : blank.cameraMove
  let imagePrompt = typeof input.imagePrompt === 'string' && input.imagePrompt ? input.imagePrompt : blank.imagePrompt
  let videoPrompt = typeof input.videoPrompt === 'string' && input.videoPrompt ? input.videoPrompt : blank.videoPrompt
  if (template) {
    imagePrompt = applyTemplateKeywords(imagePrompt, template.imagePromptKeywords)
    videoPrompt = applyTemplateKeywords(videoPrompt, template.videoPromptKeywords)
  }
  return enrichShotPrompts({
    id: typeof input.id === 'string' && input.id ? input.id : uid(),
    order,
    scale,
    cameraMove,
    durationSec:
      typeof input.durationSec === 'number' && input.durationSec > 0
        ? Math.max(1, Math.round(input.durationSec))
        : blank.durationSec,
    sceneDescription:
      typeof input.sceneDescription === 'string' && input.sceneDescription ? input.sceneDescription : blank.sceneDescription,
    imagePrompt,
    videoPrompt,
    imagePromptEn: typeof input.imagePromptEn === 'string' ? input.imagePromptEn : blank.imagePromptEn,
    videoPromptEn: typeof input.videoPromptEn === 'string' ? input.videoPromptEn : blank.videoPromptEn,
    subtitle: typeof input.subtitle === 'string' ? input.subtitle : blank.subtitle,
    audio: typeof input.audio === 'string' ? input.audio : '',
    beats: Array.isArray(input.beats) ? input.beats : blank.beats,
  })
}

export function listIdeas(options: { tag?: string; query?: string } = {}) {
  const tag = options.tag?.trim()
  const query = options.query?.trim().toLowerCase()
  const ideas = readSharedStore().ideas.filter((idea) => {
    const tagOk = !tag || tag === '全部' || idea.tags.includes(tag as IdeaTag)
    const queryOk =
      !query ||
      idea.title.toLowerCase().includes(query) ||
      idea.visualStyle.toLowerCase().includes(query) ||
      idea.tags.some((item) => item.toLowerCase().includes(query))
    return tagOk && queryOk
  })
  return { ideas: ideas.map(summarizeIdea), total: ideas.length }
}

export function getIdea(ideaId: string) {
  return { idea: publicIdea(requireIdea(ideaId)) }
}

function normalizeCharacterRefs(value: unknown): CharacterRef[] | undefined {
  if (!Array.isArray(value)) return undefined
  const refs: CharacterRef[] = []
  value.forEach((item, index) => {
    if (!item || typeof item !== 'object') return
    const raw = item as Partial<CharacterRef>
    const imageUrl = typeof raw.imageUrl === 'string' ? raw.imageUrl.trim() : ''
    if (!imageUrl) return
    const name =
      (typeof raw.name === 'string' && raw.name.trim()) ||
      (typeof raw.label === 'string' && raw.label.trim()) ||
      `角色 ${index + 1}`
    refs.push({
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `char-${index + 1}`,
      label: name,
      name,
      imageUrl,
      note: typeof raw.note === 'string' && raw.note.trim() ? raw.note.trim() : undefined,
    })
  })
  const sliced = refs.slice(0, 8)
  return sliced.length ? sliced : undefined
}

function normalizeSceneRef(value: unknown): SceneRef | null | undefined {
  if (value == null) return value === null ? null : undefined
  if (!value || typeof value !== 'object') return undefined
  const raw = value as Partial<SceneRef>
  const imageUrl = typeof raw.imageUrl === 'string' ? raw.imageUrl.trim() : ''
  if (!imageUrl) return undefined
  return {
    imageUrl,
    label: typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : undefined,
  }
}

function normalizeStyleRef(value: unknown): StyleRef | null | undefined {
  if (value == null) return value === null ? null : undefined
  if (!value || typeof value !== 'object') return undefined
  const raw = value as Partial<StyleRef>
  const imageUrl = typeof raw.imageUrl === 'string' ? raw.imageUrl.trim() : ''
  if (!imageUrl) return undefined
  return {
    imageUrl,
    label: typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : undefined,
  }
}

export function createIdea(input: {
  title: string
  tags?: IdeaTag[]
  visualStyle?: string
  targetDurationSec?: number
  shotCount?: number
  templateId?: string
  shots?: Array<Partial<Shot>>
  characterRefs?: CharacterRef[]
  sceneRef?: SceneRef | null
  styleRef?: StyleRef | null
  attachReferenceImages?: boolean
}) {
  const store = readSharedStore()
  const template = findTemplate(input.templateId, store.customTemplates)
  if (input.templateId && !template) {
    throw new Error(`未找到风格模板：${input.templateId}`)
  }
  const tags = (input.tags ?? template?.defaultTags ?? ['短视频']).filter((tag) => TAGS.includes(tag))
  const form: NewIdeaForm = {
    title: input.title,
    tags: tags.length ? tags : ['短视频'],
    visualStyle: input.visualStyle?.trim() || template?.visualStyle || '电影感写实',
    targetDurationSec: Math.max(1, Math.round(input.targetDurationSec ?? template?.defaultDurationSec ?? 30)),
    shotCount:
      typeof input.shotCount === 'number' && Number.isFinite(input.shotCount)
        ? Math.max(1, Math.min(12, Math.round(input.shotCount)))
        : undefined,
    templateId: template?.id,
  }

  let idea = createIdeaFromForm(form, template)
  if (input.shots?.length) {
    idea = {
      ...idea,
      shots: input.shots.map((shot, index) => normalizeIncomingShot(shot, index, template)),
    }
  }
  idea = touchIdea({
    ...idea,
    characterRefs: normalizeCharacterRefs(input.characterRefs) ?? idea.characterRefs,
    characterRefImage:
      (normalizeCharacterRefs(input.characterRefs) ?? idea.characterRefs)?.[0]?.imageUrl ?? idea.characterRefImage,
    sceneRef: input.sceneRef === undefined ? idea.sceneRef : normalizeSceneRef(input.sceneRef) ?? null,
    styleRef: input.styleRef === undefined ? idea.styleRef : normalizeStyleRef(input.styleRef) ?? null,
    attachReferenceImages:
      typeof input.attachReferenceImages === 'boolean' ? input.attachReferenceImages : idea.attachReferenceImages,
  })
  idea = reenrichIdeaShots(idea)

  updateSharedStore((current) => ({
    ...current,
    ideas: [idea, ...current.ideas],
  }))
  return { idea: publicIdea(idea) }
}

export function updateIdea(input: {
  ideaId: string
  characterRefs?: CharacterRef[]
  sceneRef?: SceneRef | null
  styleRef?: StyleRef | null
  attachReferenceImages?: boolean
}) {
  const idea = requireIdea(input.ideaId)
  const nextIdea = touchIdea({
    ...idea,
    characterRefs: input.characterRefs === undefined ? idea.characterRefs : normalizeCharacterRefs(input.characterRefs),
    characterRefImage:
      input.characterRefs === undefined
        ? idea.characterRefImage ?? idea.characterRefs?.[0]?.imageUrl
        : normalizeCharacterRefs(input.characterRefs)?.[0]?.imageUrl,
    sceneRef: input.sceneRef === undefined ? idea.sceneRef : normalizeSceneRef(input.sceneRef) ?? null,
    styleRef: input.styleRef === undefined ? idea.styleRef : normalizeStyleRef(input.styleRef) ?? null,
    attachReferenceImages:
      typeof input.attachReferenceImages === 'boolean' ? input.attachReferenceImages : idea.attachReferenceImages,
  })
  const enrichedIdea = reenrichIdeaShots(nextIdea)
  updateSharedStore((store) => ({
    ...store,
    ideas: store.ideas.map((item) => (item.id === idea.id ? enrichedIdea : item)),
  }))
  return { idea: publicIdea(enrichedIdea) }
}

export function updateShot(input: {
  ideaId: string
  shotId?: string
  shotIndex?: number
  scale?: ShotScale
  cameraMove?: CameraMove
  durationSec?: number
  sceneDescription?: string
  imagePrompt?: string
  videoPrompt?: string
  imagePromptEn?: string
  videoPromptEn?: string
  subtitle?: string
  usePrevShotRef?: boolean
}) {
  const idea = requireIdea(input.ideaId)
  const shots = reorderShots(idea.shots)
  const index =
    typeof input.shotIndex === 'number'
      ? input.shotIndex
      : shots.findIndex((shot) => shot.id === input.shotId)
  if (index < 0 || index >= shots.length) {
    throw new Error('未找到指定镜头，请提供有效的 shotId 或 shotIndex。')
  }

  const current = shots[index]
  const nextShot: Shot = {
    ...current,
    scale: input.scale ?? current.scale,
    cameraMove: input.cameraMove ?? current.cameraMove,
    durationSec:
      typeof input.durationSec === 'number' && Number.isFinite(input.durationSec)
        ? Math.max(1, Math.round(input.durationSec))
        : current.durationSec,
    sceneDescription: input.sceneDescription ?? current.sceneDescription,
    imagePrompt: input.imagePrompt ?? current.imagePrompt,
    videoPrompt: input.videoPrompt ?? current.videoPrompt,
    imagePromptEn: input.imagePromptEn ?? current.imagePromptEn,
    videoPromptEn: input.videoPromptEn ?? current.videoPromptEn,
    subtitle: input.subtitle ?? current.subtitle,
    usePrevShotRef: typeof input.usePrevShotRef === 'boolean' ? input.usePrevShotRef : current.usePrevShotRef,
    beats:
      input.scale || input.cameraMove || input.durationSec || input.sceneDescription || input.subtitle
        ? undefined
        : current.beats,
  }
  const enriched = enrichShotPrompts(nextShot)
  const persisted: Shot = {
    ...enriched,
    scale: input.scale ?? enriched.scale,
    cameraMove: input.cameraMove ?? enriched.cameraMove,
    durationSec:
      typeof input.durationSec === 'number' && Number.isFinite(input.durationSec)
        ? Math.max(1, Math.round(input.durationSec))
        : enriched.durationSec,
    sceneDescription: input.sceneDescription ?? enriched.sceneDescription,
    subtitle: input.subtitle ?? enriched.subtitle,
    videoPrompt: input.videoPrompt ?? enriched.videoPrompt,
    videoPromptEn: input.videoPromptEn ?? enriched.videoPromptEn,
  }

  const nextIdea = touchIdea({
    ...idea,
    shots: shots.map((shot, shotIndex) => (shotIndex === index ? persisted : shot)),
  })
  updateSharedStore((store) => ({
    ...store,
    ideas: store.ideas.map((item) => (item.id === idea.id ? nextIdea : item)),
  }))
  return { idea: publicIdea(nextIdea), shot: publicShot(persisted) }
}

export function addShot(input: {
  ideaId: string
  insertIndex?: number
  scale?: ShotScale
  cameraMove?: CameraMove
  durationSec?: number
  sceneDescription?: string
  imagePrompt?: string
  videoPrompt?: string
  imagePromptEn?: string
  videoPromptEn?: string
  subtitle?: string
}) {
  const store = readSharedStore()
  const idea = requireIdea(input.ideaId)
  const template = findTemplate(idea.templateId, store.customTemplates)
  const shots = reorderShots(idea.shots)
  const insertIndex =
    typeof input.insertIndex === 'number' ? Math.max(0, Math.min(input.insertIndex, shots.length)) : shots.length
  const blank = normalizeIncomingShot(input, insertIndex, template)
  const nextShots = [...shots.slice(0, insertIndex), blank, ...shots.slice(insertIndex)].map((shot, order) => ({
    ...shot,
    order,
  }))
  const nextIdea = touchIdea({ ...idea, shots: nextShots })
  updateSharedStore((current) => ({
    ...current,
    ideas: current.ideas.map((item) => (item.id === idea.id ? nextIdea : item)),
  }))
  return { idea: publicIdea(nextIdea), shot: publicShot(blank) }
}

export function deleteShot(input: { ideaId: string; shotId?: string; shotIndex?: number }) {
  const idea = requireIdea(input.ideaId)
  if (idea.shots.length <= 1) {
    throw new Error('每个点子至少保留 1 个镜头，无法删除最后一镜。')
  }
  const shots = reorderShots(idea.shots)
  const index =
    typeof input.shotIndex === 'number'
      ? input.shotIndex
      : shots.findIndex((shot) => shot.id === input.shotId)
  if (index < 0 || index >= shots.length) {
    throw new Error('未找到指定镜头，请提供有效的 shotId 或 shotIndex。')
  }
  const nextIdea = touchIdea({
    ...idea,
    shots: reorderShots(shots.filter((_, shotIndex) => shotIndex !== index)),
  })
  updateSharedStore((store) => ({
    ...store,
    ideas: store.ideas.map((item) => (item.id === idea.id ? nextIdea : item)),
  }))
  return { idea: publicIdea(nextIdea) }
}

export function listAllTemplates() {
  const customTemplates = readSharedStore().customTemplates
  return {
    templates: listTemplates(customTemplates).map((template) => ({
      id: template.id,
      name: template.name,
      subtitle: template.subtitle,
      description: template.description,
      defaultTags: template.defaultTags,
      visualStyle: template.visualStyle,
      defaultDurationSec: template.defaultDurationSec,
      isCustom: Boolean(template.isCustom),
    })),
  }
}

export function applyTemplate(input: {
  ideaId: string
  templateId: string
  syncTags?: boolean
  refreshShotStyle?: boolean
}) {
  const store = readSharedStore()
  const idea = requireIdea(input.ideaId)
  const template = findTemplate(input.templateId, store.customTemplates)
  if (!template) throw new Error(`未找到风格模板：${input.templateId}`)
  const nextIdea = touchIdea(
    applyTemplateToIdea(idea, template, {
      syncTags: input.syncTags,
      refreshShots: input.refreshShotStyle,
    }),
  )
  updateSharedStore((current) => ({
    ...current,
    ideas: current.ideas.map((item) => (item.id === idea.id ? nextIdea : item)),
  }))
  return { idea: publicIdea(nextIdea) }
}

export function saveCustomTemplate(input: {
  name: string
  description?: string
  ideaId?: string
  visualStyle?: string
  defaultTags?: IdeaTag[]
  imagePromptKeywords?: string
  videoPromptKeywords?: string
  defaultDurationSec?: number
}) {
  const store = readSharedStore()
  const sourceIdea = input.ideaId ? requireIdea(input.ideaId) : undefined
  const sourceTemplate = sourceIdea ? findTemplate(sourceIdea.templateId, store.customTemplates) : undefined
  const template: StyleTemplate = {
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: input.name.trim() || '未命名模板',
    subtitle: '自定义模板',
    description: input.description?.trim() || sourceIdea?.visualStyle || input.visualStyle || input.name,
    defaultTags: input.defaultTags?.length ? input.defaultTags : (sourceIdea?.tags ?? ['短视频']),
    visualStyle: input.visualStyle?.trim() || sourceIdea?.visualStyle || input.name,
    imagePromptKeywords:
      input.imagePromptKeywords?.trim() ||
      sourceIdea?.appliedTemplateKeywords?.image ||
      sourceTemplate?.imagePromptKeywords ||
      input.visualStyle ||
      input.name,
    videoPromptKeywords:
      input.videoPromptKeywords?.trim() ||
      sourceIdea?.appliedTemplateKeywords?.video ||
      sourceTemplate?.videoPromptKeywords ||
      'gentle cinematic motion',
    defaultDurationSec: input.defaultDurationSec ?? sourceIdea?.targetDurationSec ?? 30,
    recommendedShots: sourceIdea?.shots.map((shot) => ({ scale: shot.scale, cameraMove: shot.cameraMove })) ?? [
      { scale: '中景', cameraMove: '固定' },
    ],
    previewTint: sourceTemplate?.previewTint ?? {
      bg: '#1b2420',
      bg2: '#314038',
      accent: '#86b39a',
      glow: '#d7eadc',
      subject: '#eef6f0',
      line: 'rgba(134,179,154,0.35)',
    },
    isCustom: true,
  }

  updateSharedStore((current) => ({
    ...current,
    customTemplates: [...current.customTemplates, template],
  }))
  return { template }
}

export function exportStoryboard(input: { ideaId: string; format: 'markdown' | 'json' }) {
  const idea = requireIdea(input.ideaId)
  if (input.format === 'json') {
    return { format: 'json', ideaId: idea.id, content: toExportJson(idea) }
  }
  return { format: 'markdown', ideaId: idea.id, content: toMarkdown(idea) }
}

export function readIdeasResource() {
  const store = readSharedStore()
  return {
    updatedAt: store.updatedAt,
    ideas: store.ideas.map(publicIdea),
  }
}

export function readTemplatesResource() {
  return listAllTemplates()
}

export function resetStoreForTests() {
  updateSharedStore(() => ({
    ideas: structuredClone(MOCK_IDEAS),
    customTemplates: [],
    updatedAt: new Date().toISOString(),
  }))
}
