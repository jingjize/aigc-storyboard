import { characterCastLabels, characterCastNotes, normalizeCharacterCast, type CharacterCastItem } from './characterCast'

export interface CompleteSynopsisInput {
  concept?: string
  title?: string
  visualStyle?: string
  tags?: string[]
  characterNotes?: string
  characterRefs?: CharacterCastItem[]
}

export interface CompleteSynopsisResult {
  title: string
  synopsis: string
}

export function buildLocalSynopsis(input: CompleteSynopsisInput): CompleteSynopsisResult {
  const names = characterCastLabels(input.characterRefs)
  const cast = names.length ? names.join('、') : '主角'
  const inspiration = input.concept?.trim() || `${cast}面对一次必须做出选择的夜晚`
  const notes = characterCastNotes(input.characterRefs, input.characterNotes)
  const title = input.title?.trim() || `${cast}的未说完的话`
  const synopsis = [
    inspiration.replace(/[。！？!?]$/, ''),
    `故事围绕${cast}展开`,
    notes ? `人物设定：${notes}` : '',
    `${cast}先被一件具体的小事绊住，随后不得不把压在心里的话讲完，最后带着新的决定离开现场。`,
  ]
    .filter(Boolean)
    .join('。')
    .replace(/。+/g, '。')
  return { title, synopsis: synopsis.endsWith('。') ? synopsis : `${synopsis}。` }
}

export function buildCompleteSynopsisMessages(
  input: CompleteSynopsisInput,
  imageDataUrls: string[] = [],
): Array<{ role: 'system' | 'user'; content: string | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }> }> {
  const names = characterCastLabels(input.characterRefs)
  const notes = characterCastNotes(input.characterRefs, input.characterNotes)
  const text = [
    '任务：补全故事梗概 / complete-synopsis',
    `用户灵感：${input.concept?.trim() || '（空白，请根据人物参考图与角色名原创一段可拍的短片梗概）'}`,
    `可选标题：${input.title?.trim() || '请推荐一个标题'}`,
    `指定角色：${names.join('、') || '未指定，请用“主角”'}`,
    `人物备注：${notes || '无'}`,
    `视觉风格：${input.visualStyle?.trim() || '电影感写实'}`,
    `类型标签：${(input.tags ?? ['短视频']).join('、')}`,
    imageDataUrls.length
      ? '下面附上人物参考图。请结合图中人物的外貌、穿搭和气质，并严格使用指定角色名，补全或扩写故事梗概。'
      : '当前没有可用的视觉输入，请根据指定角色名、备注和用户灵感补全故事梗概。',
    '只输出 JSON：{"title":"...","synopsis":"..."}。synopsis 用简体中文，写成 3-6 句可拍的故事梗概，必须出现指定角色名。默认不要 BGM。',
  ].join('\n')

  const content =
    imageDataUrls.length > 0
      ? [
          { type: 'text' as const, text },
          ...imageDataUrls.map((url) => ({ type: 'image_url' as const, image_url: { url } })),
        ]
      : text

  return [
    {
      role: 'system',
      content:
        '你是短片编剧。根据用户灵感和指定人物补全故事梗概。只输出 JSON，不要解释。必须使用用户给出的角色名，不要擅自改名。',
    },
    { role: 'user', content },
  ]
}

export function parseCompleteSynopsis(raw: string, fallback: CompleteSynopsisInput): CompleteSynopsisResult {
  const local = buildLocalSynopsis(fallback)
  try {
    const start = raw.indexOf('{')
    const end = raw.lastIndexOf('}')
    if (start < 0 || end <= start) return local
    const parsed = JSON.parse(raw.slice(start, end + 1)) as { title?: unknown; synopsis?: unknown; concept?: unknown }
    const synopsis =
      (typeof parsed.synopsis === 'string' && parsed.synopsis.trim()) ||
      (typeof parsed.concept === 'string' && parsed.concept.trim()) ||
      local.synopsis
    const title = (typeof parsed.title === 'string' && parsed.title.trim()) || fallback.title?.trim() || local.title
    return { title, synopsis }
  } catch {
    const text = raw.trim()
    return text ? { title: fallback.title?.trim() || local.title, synopsis: text } : local
  }
}

export function synopsisImageUrls(input: CompleteSynopsisInput): string[] {
  return normalizeCharacterCast(input.characterRefs)
    .map((item) => item.imageUrl)
    .filter(Boolean)
}
