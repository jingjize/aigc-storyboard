export type PromptLanguage = 'zh' | 'en'

export interface PromptReferenceContext {
  characterLabels?: string[]
  styleLabel?: string
  visualStyle?: string
  speaker?: string
}

export interface TimedPromptShot {
  durationSec: number
  cameraMove?: string
  scale?: string
  sceneDescription?: string
  subtitle?: string
  imagePrompt: string
  videoPrompt: string
  imagePromptEn?: string
  videoPromptEn?: string
}

const REFERENCE_MARKERS = [
  '人物外观严格参考',
  '人物参考图',
  '人物外观保持',
  'character reference',
  'character appearance strictly follows',
]
const STYLE_MARKERS = [
  '画风参考图',
  '画面风格与色调严格参考',
  '画面风格参考',
  'style reference',
  'visual style and color',
]
const NO_DIALOGUE_MARKERS = ['无台词', '仅环境音', 'no dialogue', 'ambient sound only']

export function looksPrimarilyEnglish(text: string): boolean {
  const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length
  const latin = (text.match(/[A-Za-z]/g) || []).length
  return latin >= 12 && cjk < 8
}

export function extractQuotedLine(text: string): string {
  const matched = text.match(/[“"「『](.+?)[”"」』]/)
  return matched?.[1]?.trim() || ''
}

export function hasPreciseDialogue(text: string): boolean {
  const value = text.trim()
  if (!value) return false
  if (NO_DIALOGUE_MARKERS.some((marker) => value.toLowerCase().includes(marker.toLowerCase()))) return true
  return Boolean(extractQuotedLine(value) && /\d+\s*-\s*\d+s/.test(value) && /(说|says|口型|lip sync)/i.test(value))
}

export function inferSpeaker(context: PromptReferenceContext = {}, fallback = '角色'): string {
  const named = (context.characterLabels ?? []).map((item) => item.trim()).find(Boolean)
  if (named) return named
  if (context.speaker?.trim()) return context.speaker.trim()
  return fallback
}

function dialogueWindow(durationSec: number): { start: number; end: number } {
  const duration = Math.max(1, Math.round(durationSec) || 1)
  if (duration <= 3) return { start: 0, end: duration }
  if (duration <= 5) return { start: 1, end: duration - 1 }
  return { start: 2, end: duration - 1 }
}

export function buildPreciseSubtitle(
  shot: Pick<TimedPromptShot, 'durationSec' | 'subtitle' | 'sceneDescription'>,
  context: PromptReferenceContext = {},
  language: PromptLanguage = 'zh',
): string {
  const current = (shot.subtitle || '').trim()
  if (hasPreciseDialogue(current)) return current
  const line = extractQuotedLine(current) || (/[。！？!?]$/.test(current) || current.length >= 4 ? current.replace(/^[（(].+[）)]$/, '') : '')
  const noDialogue =
    !line ||
    /无对白|无台词|仅环境音|前奏|落版|【完】|OFFICIAL|概念款|示例/.test(current) ||
    current === '【完】'
  const speaker = inferSpeaker(context, language === 'en' ? 'the character' : '角色')
  const window = dialogueWindow(shot.durationSec)
  if (noDialogue) {
    return language === 'en' ? `${window.start}-${window.end}s: no dialogue, ambient sound only` : `${window.start}-${window.end}s: 无台词，仅环境音`
  }
  if (language === 'en') {
    return `${window.start}-${window.end}s: ${speaker} softly says “${line}”, lip sync with the spoken line`
  }
  return `${window.start}-${window.end}s: ${speaker}轻声说“${line}”，口型与台词同步`
}

export function ensurePreciseSubtitle(
  shot: Pick<TimedPromptShot, 'durationSec' | 'subtitle' | 'sceneDescription'>,
  context: PromptReferenceContext = {},
): string {
  return buildPreciseSubtitle(shot, context, 'zh')
}

export function buildReferenceInstruction(context: PromptReferenceContext = {}, language: PromptLanguage = 'zh'): string {
  const names = (context.characterLabels ?? []).map((item) => item.trim()).filter(Boolean)
  const styleName = context.styleLabel?.trim() || context.visualStyle?.trim()
  if (language === 'en') {
    const character = names.length
      ? `character appearance strictly follows the character reference image (${names.join(', ')})`
      : 'character appearance strictly follows the character reference image and stays consistent'
    const style = styleName
      ? `visual style and color tone strictly follow the style reference image (${styleName})`
      : 'visual style and color tone strictly follow the style reference image'
    return `${character}; ${style}`
  }
  const character = names.length
    ? `人物外观严格参考人物参考图（${names.join('、')}）`
    : '人物外观严格参考人物参考图，保持角色外形前后一致'
  const style = styleName
    ? `画面风格与色调严格参考画风参考图（${styleName}）`
    : '画面风格与色调严格参考画风参考图'
  return `${character}，${style}`
}

export function hasReferenceInstruction(text: string): boolean {
  const value = text.toLowerCase()
  const hasCharacter = REFERENCE_MARKERS.some((marker) => value.includes(marker.toLowerCase()))
  const hasStyle = STYLE_MARKERS.some((marker) => value.includes(marker.toLowerCase()))
  return hasCharacter && hasStyle
}

export function hasTimedActionScript(text: string, durationSec: number): boolean {
  const duration = Math.max(1, Math.round(durationSec) || 1)
  return /(?:^|[;\s])0-\d+s\s*:/.test(text) && new RegExp(`(?:^|[;\\s-])${duration}s\\s*:`).test(text)
}

export function hasDialogueInstruction(text: string): boolean {
  return hasPreciseDialogue(text) || Boolean(extractQuotedLine(text) && /(说|says|口型|lip sync)/i.test(text))
}

function segmentBeat(
  index: number,
  total: number,
  cameraMove: string,
  scene: string,
  language: PromptLanguage,
): string {
  const move = cameraMove || (language === 'en' ? 'static' : '固定')
  const detail = scene.replace(/（.*?）/g, '').trim() || (language === 'en' ? 'the subject completes the current beat' : '主体完成当前镜头动作')
  if (language === 'en') {
    if (index === 0) return `subject enters and establishes the opening action, expression and details become readable, camera ${move}; ${detail}`
    if (index === total - 1) return `subject completes the closing action, expression or key detail settles, camera ${move} holds the ending frame`
    return `subject advances the core action, expression and details keep changing, camera continues ${move}`
  }
  if (index === 0) return `主体进入画面并建立动作起点，表情与细节开始可读，镜头${move}；${detail}`
  if (index === total - 1) return `主体完成收束动作，表情或关键细节落定，镜头${move}并停在结束构图`
  return `主体推进核心动作，表情与细节继续变化，镜头保持${move}`
}

export function buildTimedActionScript(
  shot: Pick<TimedPromptShot, 'durationSec' | 'cameraMove' | 'sceneDescription' | 'subtitle'>,
  context: PromptReferenceContext = {},
  language: PromptLanguage = 'zh',
): string {
  const duration = Math.max(1, Math.round(shot.durationSec) || 1)
  const step = duration <= 3 ? 1 : 2
  const ranges: Array<{ start: number; end: number }> = []
  for (let start = 0; start < duration; start += step) {
    ranges.push({ start, end: Math.min(duration, start + step) })
  }
  const dialogue = buildPreciseSubtitle(shot, context, language)
  return ranges
    .map((range, index) => {
      const beat = segmentBeat(index, ranges.length, shot.cameraMove || '', shot.sceneDescription || '', language)
      const includeDialogue = index === Math.min(1, ranges.length - 1) || ranges.length === 1
      return `${range.start}-${range.end}s: ${beat}${includeDialogue ? `；${dialogue}` : ''}`
    })
    .join('; ')
}

export function ensureReferenceInstruction(
  text: string,
  context: PromptReferenceContext = {},
  language: PromptLanguage = 'zh',
): string {
  const trimmed = text.trim()
  if (hasReferenceInstruction(trimmed)) return trimmed
  const note = buildReferenceInstruction(context, language)
  return trimmed ? `${trimmed}${language === 'en' ? '. ' : '。'}${note}` : note
}

export function ensureTimedActionScript(
  text: string,
  shot: Pick<TimedPromptShot, 'durationSec' | 'cameraMove' | 'sceneDescription' | 'subtitle'>,
  context: PromptReferenceContext = {},
  language: PromptLanguage = 'zh',
): string {
  const trimmed = text.trim()
  if (hasTimedActionScript(trimmed, shot.durationSec) && hasDialogueInstruction(trimmed)) return trimmed
  const script = buildTimedActionScript(shot, context, language)
  if (hasTimedActionScript(trimmed, shot.durationSec) && !hasDialogueInstruction(trimmed)) {
    return `${trimmed}; ${buildPreciseSubtitle(shot, context, language)}`
  }
  return trimmed ? `${trimmed}; ${script}` : script
}

export function enrichImagePrompt(
  text: string,
  context: PromptReferenceContext = {},
  language: PromptLanguage = 'zh',
): string {
  return ensureReferenceInstruction(text, context, language)
}

export function enrichVideoPrompt(
  text: string,
  shot: Pick<TimedPromptShot, 'durationSec' | 'cameraMove' | 'sceneDescription' | 'subtitle'>,
  context: PromptReferenceContext = {},
  language: PromptLanguage = 'zh',
): string {
  return ensureTimedActionScript(ensureReferenceInstruction(text, context, language), shot, context, language)
}

function chineseImageSeed(shot: TimedPromptShot): string {
  const scene = (shot.sceneDescription || '').replace(/（.*?）/g, '').trim()
  const scale = shot.scale || '中景'
  return `分镜画面，${scale}，${scene || '主体清晰可读'}，电影感构图，高细节 --ar 16:9`
}

function chineseVideoSeed(shot: TimedPromptShot): string {
  const scene = (shot.sceneDescription || '').replace(/（.*?）/g, '').trim()
  return `按镜头时长完成动作与运镜，${shot.cameraMove || '固定'}，${scene || '主体动作清楚'}，24fps`
}

function englishImageSeed(shot: TimedPromptShot): string {
  if (looksPrimarilyEnglish(shot.imagePrompt)) return shot.imagePrompt
  const scene = (shot.sceneDescription || '').replace(/（.*?）/g, '').trim()
  return `storyboard frame, ${shot.scale || 'medium shot'}, ${scene || 'clear subject'}, cinematic lighting, highly detailed --ar 16:9`
}

function englishVideoSeed(shot: TimedPromptShot): string {
  if (looksPrimarilyEnglish(shot.videoPrompt)) return shot.videoPrompt
  const scene = (shot.sceneDescription || '').replace(/（.*?）/g, '').trim()
  return `cinematic ${shot.cameraMove || 'static'} shot, ${scene || 'clear subject action'}, 24fps`
}

export function resolvePromptPair(shot: TimedPromptShot): {
  imagePrompt: string
  videoPrompt: string
  imagePromptEn: string
  videoPromptEn: string
} {
  const imagePrimary = shot.imagePrompt || ''
  const videoPrimary = shot.videoPrompt || ''
  const imageEn = shot.imagePromptEn?.trim() || (looksPrimarilyEnglish(imagePrimary) ? imagePrimary : englishImageSeed(shot))
  const videoEn = shot.videoPromptEn?.trim() || (looksPrimarilyEnglish(videoPrimary) ? videoPrimary : englishVideoSeed(shot))
  const imageZh = looksPrimarilyEnglish(imagePrimary) || !imagePrimary.trim() ? chineseImageSeed(shot) : imagePrimary
  const videoZh = looksPrimarilyEnglish(videoPrimary) || !videoPrimary.trim() ? chineseVideoSeed(shot) : videoPrimary
  return { imagePrompt: imageZh, videoPrompt: videoZh, imagePromptEn: imageEn, videoPromptEn: videoEn }
}

export function enrichShotPrompts<T extends TimedPromptShot>(shot: T, context: PromptReferenceContext = {}): T {
  const pair = resolvePromptPair(shot)
  const subtitle = ensurePreciseSubtitle({ ...shot, subtitle: shot.subtitle }, context)
  const timedShot = { ...shot, subtitle }
  return {
    ...shot,
    subtitle,
    imagePrompt: enrichImagePrompt(pair.imagePrompt, context, 'zh'),
    videoPrompt: enrichVideoPrompt(pair.videoPrompt, timedShot, context, 'zh'),
    imagePromptEn: enrichImagePrompt(pair.imagePromptEn, context, 'en'),
    videoPromptEn: enrichVideoPrompt(pair.videoPromptEn, timedShot, context, 'en'),
  }
}

export function getDisplayedPrompt(shot: TimedPromptShot, kind: 'image' | 'video', language: PromptLanguage): string {
  if (language === 'en') {
    const value = kind === 'image' ? shot.imagePromptEn : shot.videoPromptEn
    if (value?.trim()) return value
    const pair = resolvePromptPair(shot)
    return kind === 'image' ? pair.imagePromptEn : pair.videoPromptEn
  }
  return kind === 'image' ? shot.imagePrompt : shot.videoPrompt
}

function ensureNamedReferenceInstruction(
  text: string,
  context: PromptReferenceContext = {},
  language: PromptLanguage = 'zh',
): string {
  const names = (context.characterLabels ?? []).map((item) => item.trim()).filter(Boolean)
  const styleName = context.styleLabel?.trim()
  const missingNames = names.filter((name) => !text.includes(name))
  const missingStyle = Boolean(styleName && !text.includes(styleName))
  if (!missingNames.length && !missingStyle) return text
  const namedContext = {
    ...context,
    characterLabels: missingNames.length ? missingNames : names,
    styleLabel: missingStyle ? styleName : context.styleLabel,
  }
  const note = buildReferenceInstruction(namedContext, language)
  return text.trim() ? `${text.trim()}${language === 'en' ? '. ' : '。'}${note}` : note
}

export function composeExportPrompt(
  kind: 'image' | 'video',
  shot: TimedPromptShot,
  context: PromptReferenceContext = {},
  language: PromptLanguage = 'zh',
): string {
  const source = getDisplayedPrompt(shot, kind, language)
  const enriched = kind === 'image' ? enrichImagePrompt(source, context, language) : enrichVideoPrompt(source, shot, context, language)
  return ensureNamedReferenceInstruction(enriched, context, language)
}

export function applyDisplayedPrompt<T extends TimedPromptShot>(
  shot: T,
  kind: 'image' | 'video',
  language: PromptLanguage,
  value: string,
): T {
  if (language === 'en') {
    return kind === 'image' ? { ...shot, imagePromptEn: value } : { ...shot, videoPromptEn: value }
  }
  return kind === 'image' ? { ...shot, imagePrompt: value } : { ...shot, videoPrompt: value }
}
