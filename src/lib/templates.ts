import { enrichImagePrompt } from '../../shared/ai/promptCanon'
import { annotateReferenceImageIndexes, referenceSlotsFromIdea } from '../../shared/ai/referenceImageIndex'
import { BUILTIN_TEMPLATES, getBuiltinTemplate } from '../data/styleTemplates'
import type { Idea, Shot, StyleTemplate } from '../types/storyboard'
import { paletteForStyle } from './imagePreview'

export const TEMPLATE_MARK_START = '【模板风格】'
export const TEMPLATE_MARK_END = '【/模板风格】'

const BUILTIN_TEMPLATE_IDS = new Set(BUILTIN_TEMPLATES.map((item) => item.id))

export function isBuiltinTemplateId(id: string): boolean {
  return BUILTIN_TEMPLATE_IDS.has(id)
}

export function mergeBuiltinTemplates(stored: StyleTemplate[] = []): StyleTemplate[] {
  const storedById = new Map(stored.map((item) => [item.id, item]))
  const builtins = BUILTIN_TEMPLATES.map((builtin) => {
    const existing = storedById.get(builtin.id)
    if (!existing) return builtin
    return {
      ...builtin,
      ...existing,
      id: builtin.id,
      isCustom: false,
    }
  })
  const custom = stored.filter((item) => item.isCustom && !isBuiltinTemplateId(item.id))
  return [...builtins, ...custom]
}

export function listTemplates(customTemplates: StyleTemplate[]): StyleTemplate[] {
  return mergeBuiltinTemplates(customTemplates)
}

export function findTemplate(id: string | undefined, customTemplates: StyleTemplate[]): StyleTemplate | undefined {
  if (!id) return undefined
  return getBuiltinTemplate(id) ?? customTemplates.find((item) => item.id === id)
}

export function stripTemplateBlock(prompt: string, previousKeywords?: string): string {
  let next = prompt.replace(/【模板风格】[\s\S]*?【\/模板风格】/g, ' ')
  if (previousKeywords?.trim()) {
    next = next.split(previousKeywords).join(' ')
  }
  return next.replace(/\s{2,}/g, ' ').replace(/\s+,/g, ',').trim()
}

export function applyTemplateKeywords(prompt: string, keywords: string, previousKeywords?: string): string {
  const base = stripTemplateBlock(prompt, previousKeywords)
  const block = `${TEMPLATE_MARK_START}${keywords}${TEMPLATE_MARK_END}`
  if (base.includes('--ar 16:9')) {
    return `${base.replace('--ar 16:9', '').trim()} ${block} --ar 16:9`.replace(/\s{2,}/g, ' ').trim()
  }
  return `${base} ${block}`.trim()
}

export function applyTemplateToIdea(
  idea: Idea,
  template: StyleTemplate,
  options: { syncTags?: boolean; refreshShots?: boolean } = {},
): Idea {
  const previous = idea.appliedTemplateKeywords
  return {
    ...idea,
    visualStyle: template.visualStyle,
    tags: options.syncTags ? [...template.defaultTags] : idea.tags,
    templateId: template.id,
    templateName: template.name,
    appliedTemplateKeywords: {
      image: template.imagePromptKeywords,
      video: template.videoPromptKeywords,
    },
    shots: idea.shots.map((shot, index) => {
      const recommended = template.recommendedShots[index % template.recommendedShots.length]
      const prevShot = index > 0 ? idea.shots[index - 1] : undefined
      const slots = referenceSlotsFromIdea(idea, shot, prevShot)
      const promptContext = {
        visualStyle: idea.visualStyle,
        characterLabels: idea.characterRefs?.map((item) => item.name || item.label),
        styleLabel: idea.styleRef?.label,
        sceneLabel: idea.sceneRef?.imageUrl ? idea.sceneRef.label?.trim() || '场景' : undefined,
        ...slots,
      }
      return {
        ...shot,
        scale: options.refreshShots && recommended ? recommended.scale : shot.scale,
        cameraMove: options.refreshShots && recommended ? recommended.cameraMove : shot.cameraMove,
        imagePrompt: annotateReferenceImageIndexes(
          enrichImagePrompt(
            applyTemplateKeywords(shot.imagePrompt, template.imagePromptKeywords, previous?.image),
            promptContext,
            'zh',
          ),
          slots,
          'zh',
        ),
        videoPrompt: annotateReferenceImageIndexes(
          applyTemplateKeywords(shot.videoPrompt, template.videoPromptKeywords, previous?.video),
          slots,
          'zh',
        ),
        imagePromptEn: shot.imagePromptEn
          ? annotateReferenceImageIndexes(
              enrichImagePrompt(
                applyTemplateKeywords(shot.imagePromptEn, template.imagePromptKeywords, previous?.image),
                promptContext,
                'en',
              ),
              slots,
              'en',
            )
          : shot.imagePromptEn,
        videoPromptEn: shot.videoPromptEn
          ? annotateReferenceImageIndexes(
              applyTemplateKeywords(shot.videoPromptEn, template.videoPromptKeywords, previous?.video),
              slots,
              'en',
            )
          : shot.videoPromptEn,
      }
    }),
  }
}

export function createCustomTemplateFromIdea(
  idea: Idea,
  name: string,
  description: string,
  customTemplates: StyleTemplate[],
): StyleTemplate {
  const source = findTemplate(idea.templateId, customTemplates)
  return {
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: name.trim() || '未命名模板',
    subtitle: '自定义模板',
    description: description.trim() || idea.visualStyle,
    defaultTags: [...idea.tags],
    visualStyle: idea.visualStyle,
    imagePromptKeywords: idea.appliedTemplateKeywords?.image || source?.imagePromptKeywords || idea.visualStyle,
    videoPromptKeywords: idea.appliedTemplateKeywords?.video || source?.videoPromptKeywords || 'gentle cinematic motion',
    defaultDurationSec: idea.targetDurationSec,
    recommendedShots: idea.shots.map((shot) => ({ scale: shot.scale, cameraMove: shot.cameraMove })),
    previewTint: source?.previewTint ?? paletteForStyle(idea.visualStyle, idea.tags),
    isCustom: true,
  }
}

export function applyTemplateToBlankShot(shot: Shot, template: StyleTemplate): Shot {
  return {
    ...shot,
    imagePrompt: applyTemplateKeywords(shot.imagePrompt, template.imagePromptKeywords),
    videoPrompt: applyTemplateKeywords(shot.videoPrompt, template.videoPromptKeywords),
    imagePromptEn: shot.imagePromptEn
      ? applyTemplateKeywords(shot.imagePromptEn, template.imagePromptKeywords)
      : shot.imagePromptEn,
    videoPromptEn: shot.videoPromptEn
      ? applyTemplateKeywords(shot.videoPromptEn, template.videoPromptKeywords)
      : shot.videoPromptEn,
  }
}
