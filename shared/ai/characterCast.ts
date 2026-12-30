export interface CharacterCastItem {
  id?: string
  name?: string
  label?: string
  imageUrl?: string
  note?: string
}

export interface NormalizedCharacterCast {
  id: string
  name: string
  label: string
  imageUrl: string
  note?: string
}

export function characterDisplayName(item: CharacterCastItem | undefined, index = 0): string {
  const named = item?.name?.trim() || item?.label?.trim()
  return named || `角色 ${index + 1}`
}

export function normalizeCharacterCast(value: unknown, max = 8): NormalizedCharacterCast[] {
  if (!Array.isArray(value)) return []
  const refs: NormalizedCharacterCast[] = []
  value.forEach((item, index) => {
    if (!item || typeof item !== 'object') return
    const raw = item as CharacterCastItem
    const imageUrl = typeof raw.imageUrl === 'string' ? raw.imageUrl.trim() : ''
    if (!imageUrl) return
    const name = characterDisplayName(raw, index)
    const note = typeof raw.note === 'string' && raw.note.trim() ? raw.note.trim() : undefined
    refs.push({
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `char-${index + 1}`,
      name,
      label: name,
      imageUrl,
      note,
    })
  })
  return refs.slice(0, max)
}

export function characterCastLabels(value: unknown): string[] {
  return normalizeCharacterCast(value).map((item) => item.name)
}

export function characterCastNotes(value: unknown, extra?: string): string {
  const cards = normalizeCharacterCast(value)
    .map((item) => (item.note ? `${item.name}：${item.note}` : item.name))
    .filter(Boolean)
  return [extra?.trim(), cards.join('；')].filter(Boolean).join('；')
}
