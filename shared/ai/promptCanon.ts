import type { Shot, ShotBeat } from '../../src/types/storyboard'
import { sanitizeShotAudio } from './audioCanon'
import { countSpokenChars } from './dialoguePacing'
import {
  annotateReferenceImageIndexes,
  assignReferenceImageIndexes,
  formatImageTokens,
  type ReferenceImageSlots,
} from './referenceImageIndex'
import {
  applyComposedVideoPrompts,
  composeVideoPromptFromBeats,
  deriveBeatsFromShot,
  ensureAntiRushLine,
  ensureDialoguePacingBeats,
  hasBeatPromptFormat,
  hasBoilerplateVideoPrompt,
  rescaleBeats,
  shouldRecomposeVideoPrompt,
  syncShotFromBeats,
} from './shotBeats'

export type PromptLanguage = 'zh' | 'en'

export interface PromptReferenceContext extends ReferenceImageSlots {
  characterLabels?: string[]
  styleLabel?: string
  sceneLabel?: string
  visualStyle?: string
  speaker?: string
  allowBgm?: boolean
}

export interface TimedPromptShot {
  durationSec: number
  cameraMove?: string
  scale?: string
  sceneDescription?: string
  subtitle?: string
  audio?: string
  beats?: ShotBeat[]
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
const SCENE_MARKERS = [
  '场景严格参考场景参考图',
  '场景参考图',
  'scene reference image',
  'scene strictly follows',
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
  return Boolean(extractQuotedLine(value) && /(说|says|口型|lip sync|台词)/i.test(value))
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

export function buildSceneReferenceNote(context: PromptReferenceContext = {}, language: PromptLanguage = 'zh'): string {
  if (context.sceneLabel === undefined) return ''
  const sceneIndex = assignReferenceImageIndexes(context).sceneIndex
  const sceneToken = sceneIndex ? ` @image ${sceneIndex}` : ''
  return language === 'en'
    ? sceneToken
      ? `Scene strictly follows the scene reference image${sceneToken}'s layout and lighting`
      : "Scene strictly follows the scene reference image's layout and lighting"
    : `场景严格参考场景参考图${sceneToken}${sceneToken ? ' ' : ''}中的空间布局与光影`
}

export function buildReferenceInstruction(context: PromptReferenceContext = {}, language: PromptLanguage = 'zh'): string {
  const names = (context.characterLabels ?? []).map((item) => item.trim()).filter(Boolean)
  const styleName = context.styleLabel?.trim() || context.visualStyle?.trim()
  const indexes = assignReferenceImageIndexes(context)
  const characterTokens = formatImageTokens(indexes.characterIndexes, language)
  const styleToken = indexes.styleIndex ? ` @image ${indexes.styleIndex}` : ''
  const sceneNote = buildSceneReferenceNote(context, language)
  const prevNote = indexes.prevShotIndex
    ? language === 'en'
      ? `previous shot reference @image ${indexes.prevShotIndex}`
      : `上一镜参考 @image ${indexes.prevShotIndex}`
    : ''
  if (language === 'en') {
    const character = names.length
      ? `character appearance strictly follows the character reference image${characterTokens ? ` ${characterTokens}` : ''} (${names.join(', ')})`
      : `character appearance strictly follows the character reference image${characterTokens ? ` ${characterTokens}` : ''} and stays consistent`
    const style = styleName
      ? `visual style and color tone strictly follow the style reference image${styleToken} (${styleName})`
      : `visual style and color tone strictly follow the style reference image${styleToken}`
    const parts = [character, style]
    if (sceneNote) parts.push(sceneNote)
    if (prevNote) parts.push(prevNote)
    return parts.join('; ')
  }
  const character = names.length
    ? `人物外观严格参考人物参考图${characterTokens ? ` ${characterTokens}` : ''}（${names.join('、')}）`
    : `人物外观严格参考人物参考图${characterTokens ? ` ${characterTokens}` : ''}，保持角色外形前后一致`
  const style = styleName
    ? `画面风格与色调严格参考画风参考图${styleToken}（${styleName}）`
    : `画面风格与色调严格参考画风参考图${styleToken}`
  const parts = [character, style]
  if (sceneNote) parts.push(sceneNote)
  if (prevNote) parts.push(prevNote)
  return parts.join('，')
}

export function hasSceneReferenceInstruction(text: string): boolean {
  const value = text.toLowerCase()
  return SCENE_MARKERS.some((marker) => value.includes(marker.toLowerCase()))
}

export function hasReferenceInstruction(text: string): boolean {
  const value = text.toLowerCase()
  const hasCharacter = REFERENCE_MARKERS.some((marker) => value.includes(marker.toLowerCase()))
  const hasStyle = STYLE_MARKERS.some((marker) => value.includes(marker.toLowerCase()))
  return hasCharacter && hasStyle
}

export function hasTimedActionScript(text: string, durationSec: number): boolean {
  return hasBeatPromptFormat(text, durationSec)
}

export function hasDialogueInstruction(text: string): boolean {
  return hasPreciseDialogue(text) || Boolean(extractQuotedLine(text) && /(说|says|口型|lip sync|台词)/i.test(text))
}

export function buildTimedActionScript(
  shot: Pick<TimedPromptShot, 'durationSec' | 'cameraMove' | 'sceneDescription' | 'subtitle' | 'beats' | 'audio' | 'scale'>,
  context: PromptReferenceContext = {},
  language: PromptLanguage = 'zh',
): string {
  return composeVideoPromptFromBeats(
    {
      durationSec: shot.durationSec,
      scale: (shot.scale as Shot['scale']) || '中景',
      cameraMove: (shot.cameraMove as Shot['cameraMove']) || '固定',
      sceneDescription: shot.sceneDescription || '',
      subtitle: shot.subtitle || '',
      audio: shot.audio,
      beats: shot.beats,
    },
    context,
    language,
  )
}

export function ensureReferenceInstruction(
  text: string,
  context: PromptReferenceContext = {},
  language: PromptLanguage = 'zh',
): string {
  const trimmed = text.trim()
  let next = trimmed
  if (!hasReferenceInstruction(trimmed)) {
    const note = buildReferenceInstruction(context, language)
    next = trimmed ? `${trimmed}${language === 'en' ? '. ' : '。'}${note}` : note
  } else if (context.sceneLabel !== undefined && !hasSceneReferenceInstruction(trimmed)) {
    const sceneNote = buildSceneReferenceNote(context, language)
    next = `${trimmed}${language === 'en' ? '. ' : '。'}${sceneNote}`
  }
  return annotateReferenceImageIndexes(next, context, language)
}

export function ensureTimedActionScript(
  text: string,
  shot: Pick<TimedPromptShot, 'durationSec' | 'cameraMove' | 'sceneDescription' | 'subtitle' | 'beats' | 'audio' | 'scale'>,
  context: PromptReferenceContext = {},
  language: PromptLanguage = 'zh',
): string {
  const trimmed = text.trim()
  if (!shouldRecomposeVideoPrompt(trimmed, shot.durationSec, shot.audio) && hasDialogueInstruction(trimmed)) return trimmed
  return buildTimedActionScript(shot, context, language)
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
  shot: Pick<TimedPromptShot, 'durationSec' | 'cameraMove' | 'sceneDescription' | 'subtitle' | 'beats' | 'audio' | 'scale'>,
  context: PromptReferenceContext = {},
  language: PromptLanguage = 'zh',
): string {
  return ensureTimedActionScript(text, shot, context, language)
}

function chineseImageSeed(shot: TimedPromptShot): string {
  const scene = (shot.sceneDescription || '').replace(/（.*?）/g, '').trim()
  const scale = shot.scale || '中景'
  return `分镜画面，${scale}，${scene || '主体清晰可读'}，电影感构图，高细节 --ar 16:9`
}

function englishImageSeed(shot: TimedPromptShot): string {
  if (looksPrimarilyEnglish(shot.imagePrompt)) return shot.imagePrompt
  const scene = (shot.sceneDescription || '').replace(/（.*?）/g, '').trim()
  return `storyboard frame, ${shot.scale || 'medium shot'}, ${scene || 'clear subject'}, cinematic lighting, highly detailed --ar 16:9`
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
  const videoEn = shot.videoPromptEn?.trim() || videoPrimary
  const imageZh = looksPrimarilyEnglish(imagePrimary) || !imagePrimary.trim() ? chineseImageSeed(shot) : imagePrimary
  const videoZh = looksPrimarilyEnglish(videoPrimary) || !videoPrimary.trim() ? '' : videoPrimary
  return { imagePrompt: imageZh, videoPrompt: videoZh, imagePromptEn: imageEn, videoPromptEn: videoEn }
}

function fillBeatDialogue(beats: ShotBeat[], subtitle: string): ShotBeat[] {
  if (beats.some((beat) => beat.dialogue?.trim() && !/无台词|仅环境音/.test(beat.dialogue))) return beats
  if (!subtitle.trim()) return beats
  return beats.map((beat, beatIndex) =>
    beatIndex === 0 ? { ...beat, dialogue: subtitle } : { ...beat, dialogue: beat.dialogue?.trim() || '无台词，仅环境音' },
  )
}

export function enrichShotPrompts<T extends TimedPromptShot>(shot: T, context: PromptReferenceContext = {}): T {
  const pair = resolvePromptPair(shot)
  const subtitle = ensurePreciseSubtitle({ ...shot, subtitle: shot.subtitle }, context)
  const durationSec = Math.max(1, Math.round(shot.durationSec) || 1)
  let beats = deriveBeatsFromShot({
    scale: (shot.scale as Shot['scale']) || '中景',
    cameraMove: (shot.cameraMove as Shot['cameraMove']) || '固定',
    durationSec,
    sceneDescription: shot.sceneDescription || '',
    subtitle,
    beats: shot.beats,
  })
  beats = fillBeatDialogue(rescaleBeats(beats, durationSec), subtitle)
  beats = ensureDialoguePacingBeats({
    scale: (shot.scale as Shot['scale']) || '中景',
    cameraMove: (shot.cameraMove as Shot['cameraMove']) || '固定',
    durationSec,
    sceneDescription: shot.sceneDescription || '',
    subtitle,
    beats,
  })
  const synced = syncShotFromBeats({
    ...(shot as unknown as Shot),
    durationSec,
    subtitle,
    beats,
    imagePrompt: pair.imagePrompt,
    videoPrompt: pair.videoPrompt,
    imagePromptEn: pair.imagePromptEn,
    videoPromptEn: pair.videoPromptEn,
  })
  const audio = sanitizeShotAudio(shot.audio, Boolean(context.allowBgm))
  const syncedWithAudio = { ...synced, audio }
  const sceneMismatchZh =
    context.sceneLabel !== undefined
      ? !hasSceneReferenceInstruction(pair.videoPrompt)
      : hasSceneReferenceInstruction(pair.videoPrompt)
  const sceneMismatchEn =
    context.sceneLabel !== undefined
      ? !hasSceneReferenceInstruction(pair.videoPromptEn || '')
      : hasSceneReferenceInstruction(pair.videoPromptEn || '')
  const recomposeZh = shouldRecomposeVideoPrompt(pair.videoPrompt, durationSec, audio) || sceneMismatchZh
  const recomposeEn = shouldRecomposeVideoPrompt(pair.videoPromptEn || '', durationSec, audio) || sceneMismatchEn
  const composed = applyComposedVideoPrompts(syncedWithAudio, context)
  const hasSpoken = countSpokenChars(subtitle) > 0 || composed.beats.some((beat) => countSpokenChars(beat.dialogue || '') > 0)
  return {
    ...shot,
    ...syncedWithAudio,
    subtitle,
    audio,
    beats: composed.beats,
    scale: composed.scale,
    cameraMove: composed.cameraMove,
    imagePrompt: annotateReferenceImageIndexes(enrichImagePrompt(pair.imagePrompt, context, 'zh'), context, 'zh'),
    videoPrompt: annotateReferenceImageIndexes(
      ensureAntiRushLine(recomposeZh ? composed.videoPrompt : pair.videoPrompt, 'zh', hasSpoken),
      context,
      'zh',
    ),
    imagePromptEn: annotateReferenceImageIndexes(enrichImagePrompt(pair.imagePromptEn, context, 'en'), context, 'en'),
    videoPromptEn: annotateReferenceImageIndexes(
      ensureAntiRushLine(recomposeEn ? composed.videoPromptEn || '' : pair.videoPromptEn, 'en', hasSpoken),
      context,
      'en',
    ),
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
  const missingScene = context.sceneLabel !== undefined && !hasSceneReferenceInstruction(text)
  if (!missingNames.length && !missingStyle && !missingScene) return text
  if (!missingNames.length && !missingStyle && missingScene) {
    const sceneNote = buildSceneReferenceNote(context, language)
    const next = text.trim() ? `${text.trim()}${language === 'en' ? '. ' : '。'}${sceneNote}` : sceneNote
    return annotateReferenceImageIndexes(next, context, language)
  }
  const namedContext = {
    ...context,
    characterLabels: missingNames.length ? missingNames : names,
    styleLabel: missingStyle ? styleName : context.styleLabel,
  }
  const note = buildReferenceInstruction(namedContext, language)
  const next = text.trim() ? `${text.trim()}${language === 'en' ? '. ' : '。'}${note}` : note
  return annotateReferenceImageIndexes(next, context, language)
}

export function composeExportPrompt(
  kind: 'image' | 'video',
  shot: TimedPromptShot,
  context: PromptReferenceContext = {},
  language: PromptLanguage = 'zh',
): string {
  const source = getDisplayedPrompt(shot, kind, language)
  if (kind === 'image') {
    return ensureNamedReferenceInstruction(enrichImagePrompt(source, context, language), context, language)
  }
  const sceneMismatch =
    context.sceneLabel !== undefined ? !hasSceneReferenceInstruction(source) : hasSceneReferenceInstruction(source)
  const prompt =
    shouldRecomposeVideoPrompt(source, shot.durationSec, shot.audio) || hasBoilerplateVideoPrompt(source) || sceneMismatch
      ? composeVideoPromptFromBeats(
          {
            durationSec: shot.durationSec,
            scale: (shot.scale as Shot['scale']) || '中景',
            cameraMove: (shot.cameraMove as Shot['cameraMove']) || '固定',
            sceneDescription: shot.sceneDescription || '',
            subtitle: shot.subtitle || '',
            audio: shot.audio,
            beats: shot.beats,
          },
          context,
          language,
        )
      : source
  return annotateReferenceImageIndexes(ensureNamedReferenceInstruction(prompt, context, language), context, language)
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
