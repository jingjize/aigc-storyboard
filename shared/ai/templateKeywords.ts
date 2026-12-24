export const TEMPLATE_MARK_START = '【模板风格】'
export const TEMPLATE_MARK_END = '【/模板风格】'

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
