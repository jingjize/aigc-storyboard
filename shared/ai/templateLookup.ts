import { getBuiltinTemplate } from '../../src/data/styleTemplates'
import type { StyleTemplate } from '../../src/types/storyboard'

export function findTemplate(id: string | undefined, customTemplates: StyleTemplate[]): StyleTemplate | undefined {
  if (!id) return undefined
  return getBuiltinTemplate(id) ?? customTemplates.find((item) => item.id === id)
}
