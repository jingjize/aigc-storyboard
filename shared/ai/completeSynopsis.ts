import { characterCastLabels, characterCastNotes, normalizeCharacterCast, type CharacterCastItem } from './characterCast'
import { parseModelJson, StoryboardParseError } from './jsonExtract'

export interface CompleteSynopsisSceneRef {
  imageUrl?: string
  label?: string
}

export interface CompleteSynopsisInput {
  concept?: string
  title?: string
  visualStyle?: string
  tags?: string[]
  characterNotes?: string
  characterRefs?: CharacterCastItem[]
  sceneRef?: CompleteSynopsisSceneRef | null
}

export function normalizeSynopsisSceneRef(value: unknown): CompleteSynopsisSceneRef | undefined {
  if (!value || typeof value !== 'object') return undefined
  const raw = value as CompleteSynopsisSceneRef
  const imageUrl = typeof raw.imageUrl === 'string' ? raw.imageUrl.trim() : ''
  const label = typeof raw.label === 'string' ? raw.label.trim() : ''
  if (!imageUrl && !label) return undefined
  return {
    imageUrl: imageUrl || undefined,
    label: label || undefined,
  }
}

export function synopsisSceneNote(input: CompleteSynopsisInput): string {
  return input.sceneRef?.label?.trim() || ''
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
  const sceneNote = synopsisSceneNote(input)
  const title = input.title?.trim() || `${cast}的未说完的话`
  const synopsis = [
    inspiration.replace(/[。！？!?]$/, ''),
    `故事围绕${cast}展开`,
    notes ? `人物设定：${notes}` : '',
    sceneNote ? `场景设定：${sceneNote}` : input.sceneRef?.imageUrl ? '故事发生在场景参考图所示的空间里' : '',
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
  const sceneNote = synopsisSceneNote(input)
  const hasSceneImage = Boolean(input.sceneRef?.imageUrl?.trim())
  const text = [
    '任务：补全故事梗概 / complete-synopsis',
    `用户灵感：${input.concept?.trim() || '（空白，请根据人物参考图、场景参考图与角色名原创一段可拍的短片梗概）'}`,
    `可选标题：${input.title?.trim() || '请推荐一个标题'}`,
    `指定角色：${names.join('、') || '未指定，请用“主角”'}`,
    `人物备注：${notes || '无'}`,
    `场景说明：${sceneNote || (hasSceneImage ? '已提供场景参考图，请结合图中空间布局与光影' : '无')}`,
    `视觉风格：${input.visualStyle?.trim() || '电影感写实'}`,
    `类型标签：${(input.tags ?? ['短视频']).join('、')}`,
    imageDataUrls.length
      ? '下面附上参考图，顺序为人物参考图，然后是场景参考图。请结合图中人物的外貌、穿搭和气质，以及场景的空间布局与光影，并严格使用指定角色名，补全或扩写故事梗概。'
      : '当前没有可用的视觉输入，请根据指定角色名、人物备注、场景说明和用户灵感补全故事梗概。',
    '只输出 JSON：{"title":"...","synopsis":"..."}。synopsis 用简体中文，写成 3-6 句可拍的故事梗概，必须出现指定角色名。中文对话使用中文全角引号 “”，不要在 JSON 字符串里写未转义的英文双引号。默认不要 BGM。',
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
        '你是短片编剧。根据用户灵感、指定人物和场景设定补全故事梗概。只输出 JSON，不要解释。必须使用用户给出的角色名，不要擅自改名。若提供了场景说明或场景参考图，梗概要贴合该空间与氛围。',
    },
    { role: 'user', content },
  ]
}

export function parseCompleteSynopsis(raw: string, fallback: CompleteSynopsisInput): CompleteSynopsisResult {
  const local = buildLocalSynopsis(fallback)
  let parsed: { title?: unknown; synopsis?: unknown; concept?: unknown }
  try {
    parsed = parseModelJson(raw) as { title?: unknown; synopsis?: unknown; concept?: unknown }
  } catch (error) {
    if (error instanceof StoryboardParseError) throw error
    throw new StoryboardParseError('故事梗概 JSON 无法解析，请重试或改用本地模拟生成。原因：JSON 语法错误')
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new StoryboardParseError('故事梗概 JSON 根节点必须是对象。', 'synopsis-root')
  }
  const synopsis =
    (typeof parsed.synopsis === 'string' && parsed.synopsis.trim()) ||
    (typeof parsed.concept === 'string' && parsed.concept.trim()) ||
    ''
  if (!synopsis) {
    throw new StoryboardParseError('故事梗概 JSON 缺少 synopsis。', 'synopsis-missing')
  }
  const title = (typeof parsed.title === 'string' && parsed.title.trim()) || fallback.title?.trim() || local.title
  return { title, synopsis }
}

export function synopsisImageUrls(input: CompleteSynopsisInput): string[] {
  const urls = normalizeCharacterCast(input.characterRefs)
    .map((item) => item.imageUrl)
    .filter(Boolean)
  const sceneUrl = input.sceneRef?.imageUrl?.trim()
  if (sceneUrl) urls.push(sceneUrl)
  return urls
}
