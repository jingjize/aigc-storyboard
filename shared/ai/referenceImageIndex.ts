export type PromptLanguage = 'zh' | 'en'

export interface ReferenceImageSlots {
  characterRefCount?: number
  styleRefEnabled?: boolean
  sceneRefEnabled?: boolean
  prevShotRefEnabled?: boolean
}

export interface ReferenceImageIndexes {
  characterIndexes: number[]
  styleIndex?: number
  sceneIndex?: number
  prevShotIndex?: number
}

export function assignReferenceImageIndexes(slots: ReferenceImageSlots = {}): ReferenceImageIndexes {
  let next = 1
  const characterCount = Math.max(0, Math.round(slots.characterRefCount || 0))
  const characterIndexes = Array.from({ length: characterCount }, () => next++)
  const styleIndex = slots.styleRefEnabled ? next++ : undefined
  const sceneIndex = slots.sceneRefEnabled ? next++ : undefined
  const prevShotIndex = slots.prevShotRefEnabled ? next++ : undefined
  return { characterIndexes, styleIndex, sceneIndex, prevShotIndex }
}

export function formatImageTokens(indexes: number[], language: PromptLanguage = 'zh'): string {
  if (!indexes.length) return ''
  return indexes.map((index) => `@image ${index}`).join(language === 'en' ? ', ' : '、')
}

export function referenceSlotsFromIdea(
  idea: {
    characterRefs?: Array<{ imageUrl?: string }>
    styleRef?: { imageUrl?: string } | null
    sceneRef?: { imageUrl?: string } | null
  },
  shot?: { usePrevShotRef?: boolean } | null,
  prevShot?: { imageUrl?: string } | null,
): ReferenceImageSlots {
  return {
    characterRefCount: (idea.characterRefs ?? []).filter((item) => item.imageUrl?.trim()).length,
    styleRefEnabled: Boolean(idea.styleRef?.imageUrl?.trim()),
    sceneRefEnabled: Boolean(idea.sceneRef?.imageUrl?.trim()),
    prevShotRefEnabled: Boolean(shot?.usePrevShotRef && prevShot?.imageUrl?.trim()),
  }
}

function hasAnyIndex(indexes: ReferenceImageIndexes): boolean {
  return Boolean(
    indexes.characterIndexes.length || indexes.styleIndex || indexes.sceneIndex || indexes.prevShotIndex,
  )
}

function replaceAnchor(text: string, pattern: RegExp, replacement: string): string {
  if (!pattern.test(text)) return text
  pattern.lastIndex = 0
  return text.replace(pattern, replacement)
}

export function annotateReferenceImageIndexes(
  text: string,
  slots: ReferenceImageSlots = {},
  language: PromptLanguage = 'zh',
): string {
  const indexes = assignReferenceImageIndexes(slots)
  if (!text.trim() || !hasAnyIndex(indexes)) return text
  let next = text

  if (language === 'en') {
    if (indexes.characterIndexes.length) {
      const tokens = formatImageTokens(indexes.characterIndexes, 'en')
      next = replaceAnchor(
        next,
        /character reference image(?:s)?(?:\s*@image\s+\d+(?:,\s*@image\s+\d+)*)?/i,
        `character reference image ${tokens}`,
      )
    }
    if (indexes.styleIndex) {
      next = replaceAnchor(
        next,
        /style reference image(?:\s*@image\s+\d+)?/i,
        `style reference image @image ${indexes.styleIndex}`,
      )
    }
    if (indexes.sceneIndex) {
      next = replaceAnchor(
        next,
        /scene reference image(?:\s*@image\s+\d+)?/i,
        `scene reference image @image ${indexes.sceneIndex}`,
      )
    }
    if (indexes.prevShotIndex && !next.includes(`@image ${indexes.prevShotIndex}`)) {
      const clause = `previous shot reference @image ${indexes.prevShotIndex}`
      if (!/previous shot reference/i.test(next)) {
        next = next.trim() ? `${next.trim()}; ${clause}` : clause
      } else {
        next = replaceAnchor(
          next,
          /previous shot reference(?:\s*@image\s+\d+)?/i,
          clause,
        )
      }
    }
    return next
  }

  if (indexes.characterIndexes.length) {
    const tokens = formatImageTokens(indexes.characterIndexes, 'zh')
    next = replaceAnchor(
      next,
      /人物参考图(?:\s*@image\s+\d+(?:、\s*@image\s+\d+)*)?/,
      `人物参考图 ${tokens}`,
    )
  }
  if (indexes.styleIndex) {
    next = replaceAnchor(next, /画风参考图(?:\s*@image\s+\d+)?/, `画风参考图 @image ${indexes.styleIndex}`)
  }
  if (indexes.sceneIndex) {
    next = replaceAnchor(next, /场景参考图(?:\s*@image\s+\d+)?/, `场景参考图 @image ${indexes.sceneIndex}`)
  }
  if (indexes.prevShotIndex && !next.includes(`@image ${indexes.prevShotIndex}`)) {
    const clause = `上一镜参考 @image ${indexes.prevShotIndex}`
    if (!next.includes('上一镜参考')) {
      next = next.trim() ? `${next.trim()}，${clause}` : clause
    } else {
      next = replaceAnchor(next, /上一镜参考(?:\s*@image\s+\d+)?/, clause)
    }
  }
  return next
}
