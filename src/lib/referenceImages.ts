import { referenceSlotsFromIdea } from '../../shared/ai/referenceImageIndex'
import type { GenerateImageReference } from './aiClient'
import type { Idea, Shot } from '../types/storyboard'

export const MAX_CHARACTER_REFS = 8
export const MAX_GENERATE_REFERENCE_IMAGES = 10
export const UNSUPPORTED_REFERENCE_WARNING =
  '当前模型不支持参考图输入，切换 WaveSpeedAI · Seedream 5.5 可自动带入参考图。'

export function ideaHasReferenceImages(idea: Idea): boolean {
  return Boolean(
    idea.characterRefs?.some((item) => item.imageUrl) || idea.sceneRef?.imageUrl || idea.styleRef?.imageUrl,
  )
}

export function shouldAttachReferenceImages(idea: Idea): boolean {
  if (!ideaHasReferenceImages(idea)) return false
  return idea.attachReferenceImages !== false
}

export function ideaSceneLabel(idea: Pick<Idea, 'sceneRef'>): string | undefined {
  if (!idea.sceneRef?.imageUrl) return undefined
  return idea.sceneRef.label?.trim() || '场景'
}

export function ideaPromptContext(idea: Idea, shot?: Shot, prevShot?: Shot | null) {
  return {
    visualStyle: idea.visualStyle,
    characterLabels: idea.characterRefs?.map((item) => item.name || item.label),
    styleLabel: idea.styleRef?.label,
    sceneLabel: ideaSceneLabel(idea),
    ...referenceSlotsFromIdea(idea, shot, prevShot),
  }
}

export function collectIdeaReferenceImages(idea: Idea): GenerateImageReference[] {
  const refs: GenerateImageReference[] = []
  for (const item of idea.characterRefs ?? []) {
    if (!item.imageUrl) continue
    refs.push({ kind: 'character', label: item.name || item.label, imageUrl: item.imageUrl })
  }
  if (idea.sceneRef?.imageUrl) {
    refs.push({
      kind: 'scene',
      label: idea.sceneRef.label || '场景',
      imageUrl: idea.sceneRef.imageUrl,
    })
  }
  if (idea.styleRef?.imageUrl) {
    refs.push({
      kind: 'style',
      label: idea.styleRef.label || '画面风格',
      imageUrl: idea.styleRef.imageUrl,
    })
  }
  return refs
}

export function mergeGenerateReferences(
  ideaRefs: GenerateImageReference[],
  prevShot?: Pick<Shot, 'imageUrl'> | null,
  usePrevShotRef = false,
): GenerateImageReference[] {
  const merged: GenerateImageReference[] = []
  const seen = new Set<string>()
  const push = (item: GenerateImageReference) => {
    const key = item.imageUrl.trim()
    if (!key || seen.has(key)) return
    seen.add(key)
    merged.push(item)
  }
  for (const item of ideaRefs) push(item)
  if (usePrevShotRef && prevShot?.imageUrl) {
    push({ kind: 'prev-shot', label: '上一镜', imageUrl: prevShot.imageUrl })
  }
  return merged.slice(0, MAX_GENERATE_REFERENCE_IMAGES)
}
