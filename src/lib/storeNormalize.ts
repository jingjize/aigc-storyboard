import { MOCK_IDEAS } from '../data/mockIdeas'
import { enrichShotPrompts } from '../../shared/ai/promptCanon'
import { referenceSlotsFromIdea } from '../../shared/ai/referenceImageIndex'
import { BUILTIN_TEMPLATES } from '../data/styleTemplates'
import type { CharacterRef, Idea, IdeaTag, SceneRef, StyleRef, StyleTemplate } from '../types/storyboard'
import { normalizeShot } from './preview'

const MAX_CHARACTER_REFS = 8

const IDEA_TAGS: IdeaTag[] = ['短视频', 'ACG', 'MV']

export interface StoryboardStore {
  ideas: Idea[]
  customTemplates: StyleTemplate[]
  updatedAt: string
}

function normalizeCharacterRefs(value: unknown, primaryImage?: unknown): CharacterRef[] | undefined {
  const refs: CharacterRef[] = []
  if (Array.isArray(value)) {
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
  }
  const sliced = refs.slice(0, MAX_CHARACTER_REFS)
  if (!sliced.length && typeof primaryImage === 'string' && primaryImage.trim()) {
    return [{ id: 'char-primary', label: '角色 1', name: '角色 1', imageUrl: primaryImage.trim() }]
  }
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

export function normalizeIdeas(ideas: Idea[]): Idea[] {
  return ideas.map((idea) => {
    const characterRefs = normalizeCharacterRefs(idea.characterRefs, idea.characterRefImage)
    return {
      ...idea,
      templateId: typeof idea.templateId === 'string' ? idea.templateId : undefined,
      templateName: typeof idea.templateName === 'string' ? idea.templateName : undefined,
      appliedTemplateKeywords:
        idea.appliedTemplateKeywords &&
        typeof idea.appliedTemplateKeywords.image === 'string' &&
        typeof idea.appliedTemplateKeywords.video === 'string'
          ? idea.appliedTemplateKeywords
          : undefined,
      updatedAt: typeof idea.updatedAt === 'string' ? idea.updatedAt : idea.createdAt,
      targetDurationSec: Math.max(1, Math.round(idea.targetDurationSec) || 1),
      shots: Array.isArray(idea.shots)
        ? idea.shots.map((shot, index, shots) => {
            const normalized = normalizeShot(shot)
            const prevShot = index > 0 ? shots[index - 1] : undefined
            return enrichShotPrompts(normalized, {
              visualStyle: idea.visualStyle,
              characterLabels: characterRefs?.map((item) => item.name || item.label),
              styleLabel: idea.styleRef?.label,
              sceneLabel: idea.sceneRef?.imageUrl ? idea.sceneRef.label?.trim() || '场景' : undefined,
              ...referenceSlotsFromIdea(
                { characterRefs, styleRef: idea.styleRef, sceneRef: idea.sceneRef },
                normalized,
                prevShot,
              ),
            })
          })
        : [],
      characterRefs,
      characterRefImage:
        (typeof idea.characterRefImage === 'string' && idea.characterRefImage.trim()) || characterRefs?.[0]?.imageUrl,
      sceneRef: normalizeSceneRef(idea.sceneRef),
      styleRef: normalizeStyleRef(idea.styleRef),
      attachReferenceImages: typeof idea.attachReferenceImages === 'boolean' ? idea.attachReferenceImages : undefined,
    }
  })
}

function isTint(value: unknown): value is StyleTemplate['previewTint'] {
  if (!value || typeof value !== 'object') return false
  const tint = value as Record<string, unknown>
  return ['bg', 'bg2', 'accent', 'glow', 'subject', 'line'].every((key) => typeof tint[key] === 'string')
}

export function normalizeTemplate(value: unknown): StyleTemplate | null {
  if (!value || typeof value !== 'object') return null
  const item = value as Partial<StyleTemplate>
  if (typeof item.id !== 'string' || typeof item.name !== 'string') return null
  const tags = Array.isArray(item.defaultTags)
    ? item.defaultTags.filter((tag): tag is IdeaTag => IDEA_TAGS.includes(tag as IdeaTag))
    : (['短视频'] as IdeaTag[])
  return {
    id: item.id,
    name: item.name,
    subtitle: typeof item.subtitle === 'string' ? item.subtitle : '自定义模板',
    description: typeof item.description === 'string' ? item.description : '',
    defaultTags: tags.length ? tags : ['短视频'],
    visualStyle: typeof item.visualStyle === 'string' ? item.visualStyle : item.name,
    imagePromptKeywords: typeof item.imagePromptKeywords === 'string' ? item.imagePromptKeywords : item.name,
    videoPromptKeywords: typeof item.videoPromptKeywords === 'string' ? item.videoPromptKeywords : 'gentle cinematic motion',
    defaultDurationSec: typeof item.defaultDurationSec === 'number' ? item.defaultDurationSec : 30,
    recommendedShots: Array.isArray(item.recommendedShots) ? item.recommendedShots : [],
    previewTint: isTint(item.previewTint)
      ? item.previewTint
      : {
          bg: '#1b2420',
          bg2: '#314038',
          accent: '#86b39a',
          glow: '#d7eadc',
          subject: '#eef6f0',
          line: 'rgba(134,179,154,0.35)',
        },
    isCustom: true,
  }
}

export function createInitialStore(): StoryboardStore {
  return {
    ideas: normalizeIdeas(structuredClone(MOCK_IDEAS)),
    customTemplates: [],
    updatedAt: new Date().toISOString(),
  }
}

export function normalizeStore(value: unknown): StoryboardStore | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Partial<StoryboardStore>
  if (!Array.isArray(raw.ideas)) return null
  const ideas = normalizeIdeas(raw.ideas as Idea[])
  if (ideas.length === 0) return null
  const storedTemplates = Array.isArray(raw.customTemplates)
    ? raw.customTemplates.map(normalizeTemplate).filter((item): item is StyleTemplate => Boolean(item))
    : []
  const builtinIds = new Set(BUILTIN_TEMPLATES.map((item) => item.id))
  const customTemplates = storedTemplates.filter((item) => item.isCustom && !builtinIds.has(item.id))
  return {
    ideas,
    customTemplates,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
  }
}

function ideaStamp(idea: Idea): string {
  return idea.updatedAt || idea.createdAt || ''
}

export function mergeStores(local: StoryboardStore, remote: StoryboardStore): StoryboardStore {
  const ideas = new Map<string, Idea>()
  for (const idea of remote.ideas) ideas.set(idea.id, idea)
  for (const idea of local.ideas) {
    const existing = ideas.get(idea.id)
    if (!existing || ideaStamp(idea) >= ideaStamp(existing)) {
      ideas.set(idea.id, idea)
    }
  }

  const templates = new Map<string, StyleTemplate>()
  for (const template of remote.customTemplates) templates.set(template.id, template)
  for (const template of local.customTemplates) templates.set(template.id, template)

  const localNewer = local.updatedAt >= remote.updatedAt
  if (localNewer) {
    for (const idea of remote.ideas) {
      if (!local.ideas.some((item) => item.id === idea.id) && ideaStamp(idea) > local.updatedAt) {
        ideas.set(idea.id, idea)
      }
    }
  } else {
    for (const idea of local.ideas) {
      if (!remote.ideas.some((item) => item.id === idea.id) && ideaStamp(idea) <= remote.updatedAt) {
        ideas.delete(idea.id)
      }
    }
  }

  return {
    ideas: [...ideas.values()],
    customTemplates: [...templates.values()],
    updatedAt: new Date().toISOString(),
  }
}

export function touchIdea(idea: Idea): Idea {
  return { ...idea, updatedAt: new Date().toISOString() }
}
