import type { GenerateImageReference } from './aiClient'
import type { Idea } from '../types/storyboard'

export const MAX_CHARACTER_REFS = 8
export const UNSUPPORTED_REFERENCE_WARNING =
  '当前模型不支持参考图输入，切换 WaveSpeedAI · Seedream 5.5 可自动带入参考图。'

export function ideaHasReferenceImages(idea: Idea): boolean {
  return Boolean(idea.characterRefs?.some((item) => item.imageUrl) || idea.styleRef?.imageUrl)
}

export function shouldAttachReferenceImages(idea: Idea): boolean {
  if (!ideaHasReferenceImages(idea)) return false
  return idea.attachReferenceImages !== false
}

export function collectIdeaReferenceImages(idea: Idea): GenerateImageReference[] {
  const refs: GenerateImageReference[] = []
  for (const item of idea.characterRefs ?? []) {
    if (!item.imageUrl) continue
    refs.push({ kind: 'character', label: item.label, imageUrl: item.imageUrl })
  }
  if (idea.styleRef?.imageUrl) {
    refs.push({
      kind: 'style',
      label: idea.styleRef.label || '画面风格',
      imageUrl: idea.styleRef.imageUrl,
    })
  }
  return refs.slice(0, 10)
}
