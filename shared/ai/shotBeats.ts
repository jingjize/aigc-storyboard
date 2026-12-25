import type { CameraMove, Shot, ShotBeat, ShotScale } from '../../src/types/storyboard'
import { audioHasExplicitBgm, formatVideoPromptAudioLine, promptHasDefaultNoBgmLine } from './audioCanon'
import { analyzeDialoguePacing, ANTI_RUSH_EN, ANTI_RUSH_ZH, countSpokenChars } from './dialoguePacing'
import {
  assignReferenceImageIndexes,
  formatImageTokens,
  type ReferenceImageSlots,
} from './referenceImageIndex'
import { CAMERA_MOVES, SHOT_SCALES } from './types'

export type BeatPromptLanguage = 'zh' | 'en'

export interface BeatPromptContext extends ReferenceImageSlots {
  characterLabels?: string[]
  styleLabel?: string
  sceneLabel?: string
  visualStyle?: string
}

export const BEAT_SHOT_TYPES = ['特写', '近景', '中景', '全景', '远景', '大远景', '俯拍', '过肩'] as const
export const BEAT_CAMERA_MOVES = ['固定', '推镜', '拉镜', '摇镜', '移镜', '跟拍', '跟镜', '环绕', '升降', '切镜', '静止'] as const

const BOILERPLATE_MARKERS = [
  '按镜头时长完成动作与运镜',
  '主体进入画面并建立动作起点',
  '主体推进核心动作',
  '主体完成收束动作',
  '表情与细节开始可读',
  '表情与细节继续变化',
  '表情或关键细节落定',
  'subject enters and establishes the opening action',
  'subject advances the core action',
  'subject completes the closing action',
]

const SCALE_PROGRESSION: ShotScale[] = ['全景', '中景', '近景', '特写', '中景']
const MOVE_PROGRESSION = ['推镜', '跟拍', '固定', '摇镜', '拉镜']

function uid(): string {
  return `beat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function extractQuotedLine(text: string): string {
  const matched = text.match(/[“"「『](.+?)[”"」』]/)
  return matched?.[1]?.trim() || ''
}

export function hasBoilerplateVideoPrompt(text: string): boolean {
  return BOILERPLATE_MARKERS.some((marker) => text.includes(marker))
}

export function hasBeatPromptFormat(text: string, durationSec: number): boolean {
  const duration = Math.max(1, Math.round(durationSec) || 1)
  return /(?:^|\n)0-\d+s｜/.test(text) && new RegExp(`(?:^|\\n)\\d+-${duration}s｜`).test(text)
}

export function mapBeatScale(value: string, fallback: ShotScale = '中景'): ShotScale {
  const matched = SHOT_SCALES.find((item) => value.includes(item))
  if (matched) return matched
  if (value.includes('俯拍')) return '远景'
  if (value.includes('过肩')) return '近景'
  return fallback
}

export function mapBeatMove(value: string, fallback: CameraMove = '固定'): CameraMove {
  if (value.includes('跟拍')) return '跟镜'
  if (value.includes('静止')) return '固定'
  if (value.includes('切镜')) return '固定'
  return CAMERA_MOVES.find((item) => value.includes(item)) ?? fallback
}

function beatCountForDuration(durationSec: number): number {
  if (durationSec >= 6) return 3
  if (durationSec >= 4) return 2
  return 1
}

function splitRanges(durationSec: number, count: number): Array<{ startSec: number; endSec: number }> {
  const duration = Math.max(1, Math.round(durationSec) || 1)
  const size = Math.max(1, Math.floor(duration / count))
  const ranges: Array<{ startSec: number; endSec: number }> = []
  let start = 0
  for (let index = 0; index < count; index += 1) {
    const end = index === count - 1 ? duration : Math.min(duration, start + size)
    ranges.push({ startSec: start, endSec: Math.max(start + 1, end) })
    start = ranges[index].endSec
  }
  if (ranges.length) ranges[ranges.length - 1].endSec = duration
  return ranges
}

function cleanScene(text: string): string {
  return text.replace(/（示例数据）/g, '').replace(/（本地模拟生成 · 示例）/g, '').trim()
}

function hasSpokenDialogue(text: string | undefined): boolean {
  return countSpokenChars(text || '') > 0
}

function dialogueForBeat(subtitle: string, index: number, total: number): string {
  const value = subtitle.trim()
  if (!value) return ''
  if (/无台词|仅环境音/.test(value) && !hasSpokenDialogue(value)) return index === 0 ? '无台词，仅环境音' : '无台词，仅环境音'
  if (index === 0) return value
  return total > 1 ? '无台词，仅环境音' : ''
}

function splitDialogueAwareRanges(durationSec: number, dialogue: string): Array<{ startSec: number; endSec: number }> {
  const duration = Math.max(1, Math.round(durationSec) || 1)
  const pacing = analyzeDialoguePacing(dialogue, duration)
  if (!pacing.spokenChars) return splitRanges(duration, beatCountForDuration(duration))
  const speakNeed = pacing.recommendedDurationSec ?? 1
  if (duration <= speakNeed || duration < 4) return [{ startSec: 0, endSec: duration }]
  const speakEnd = Math.min(duration - 1, Math.max(speakNeed, 1))
  const rest = duration - speakEnd
  if (rest >= 4) {
    const mid = speakEnd + Math.max(1, Math.floor(rest / 2))
    return [
      { startSec: 0, endSec: speakEnd },
      { startSec: speakEnd, endSec: mid },
      { startSec: mid, endSec: duration },
    ]
  }
  return [
    { startSec: 0, endSec: speakEnd },
    { startSec: speakEnd, endSec: duration },
  ]
}

export function normalizeBeats(value: unknown, durationSec: number): ShotBeat[] {
  if (!Array.isArray(value)) return []
  const duration = Math.max(1, Math.round(durationSec) || 1)
  const beats: ShotBeat[] = []
  value.forEach((item, index) => {
    if (!item || typeof item !== 'object') return
    const raw = item as Partial<ShotBeat>
    const startSec = Math.min(duration - 1, Math.max(0, Math.round(typeof raw.startSec === 'number' ? raw.startSec : index)))
    const endSec = Math.min(duration, Math.max(startSec + 1, Math.round(typeof raw.endSec === 'number' ? raw.endSec : startSec + 1)))
    const action = typeof raw.action === 'string' ? raw.action.trim() : ''
    if (!action && typeof raw.shotType !== 'string') return
    if (endSec <= startSec) return
    beats.push({
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : uid(),
      startSec,
      endSec,
      shotType: typeof raw.shotType === 'string' && raw.shotType.trim() ? raw.shotType.trim() : '中景',
      cameraMove: typeof raw.cameraMove === 'string' && raw.cameraMove.trim() ? raw.cameraMove.trim() : '固定',
      action: action || '画面继续推进当前动作',
      dialogue: typeof raw.dialogue === 'string' && raw.dialogue.trim() ? raw.dialogue.trim() : undefined,
    })
  })
  return beats
}

export function deriveBeatsFromShot(
  shot: Pick<Shot, 'scale' | 'cameraMove' | 'durationSec' | 'sceneDescription' | 'subtitle' | 'beats'>,
): ShotBeat[] {
  const existing = normalizeBeats(shot.beats, shot.durationSec)
  if (existing.length) return existing
  const duration = Math.max(1, Math.round(shot.durationSec) || 1)
  const ranges = splitDialogueAwareRanges(duration, shot.subtitle)
  const scene = cleanScene(shot.sceneDescription) || '主体完成当前镜头里的具体动作'
  const actions = [
    `${scene}。先看清空间位置和人物朝向。`,
    `${scene}。动作推进到关键表情或道具细节。`,
    `${scene}。动作落到结束构图，停在可剪辑的稳定画面。`,
  ]
  const scaleIndex = Math.max(0, SCALE_PROGRESSION.indexOf(shot.scale))
  return ranges.map((range, index) => ({
    id: uid(),
    startSec: range.startSec,
    endSec: range.endSec,
    shotType: index === 0 ? shot.scale : SCALE_PROGRESSION[(scaleIndex + index) % SCALE_PROGRESSION.length],
    cameraMove: index === 0 ? shot.cameraMove : MOVE_PROGRESSION[index % MOVE_PROGRESSION.length],
    action: actions[Math.min(index, actions.length - 1)],
    dialogue: dialogueForBeat(shot.subtitle, index, ranges.length) || undefined,
  }))
}

export function ensureDialoguePacingBeats(
  shot: Pick<Shot, 'scale' | 'cameraMove' | 'durationSec' | 'sceneDescription' | 'subtitle' | 'beats'>,
): ShotBeat[] {
  const beats = deriveBeatsFromShot(shot)
  const tight = beats.some((beat) => analyzeDialoguePacing(beat.dialogue || '', beat.endSec - beat.startSec).isTight)
  if (!tight) return beats
  return deriveBeatsFromShot({ ...shot, beats: undefined })
}

export function extendBeatToRecommendedDuration(beats: ShotBeat[], beatId: string): { beats: ShotBeat[]; durationSec: number } {
  const index = beats.findIndex((beat) => beat.id === beatId)
  if (index < 0) {
    return { beats, durationSec: beats[beats.length - 1]?.endSec || 1 }
  }
  const current = beats[index]
  const pacing = analyzeDialoguePacing(current.dialogue || '', current.endSec - current.startSec)
  if (!pacing.recommendedDurationSec || !pacing.isTight) {
    return { beats, durationSec: beats[beats.length - 1]?.endSec || current.endSec }
  }
  const nextDuration = pacing.recommendedDurationSec
  const delta = nextDuration - (current.endSec - current.startSec)
  const nextBeats = beats.map((beat, beatIndex) => {
    if (beatIndex < index) return beat
    if (beatIndex === index) return { ...beat, endSec: beat.startSec + nextDuration }
    return { ...beat, startSec: beat.startSec + delta, endSec: beat.endSec + delta }
  })
  return { beats: nextBeats, durationSec: nextBeats[nextBeats.length - 1]?.endSec || nextDuration }
}

export function rescaleBeats(beats: ShotBeat[], durationSec: number): ShotBeat[] {
  if (!beats.length) return beats
  const duration = Math.max(1, Math.round(durationSec) || 1)
  if (duration < beats.length) {
    return beats.slice(0, duration).map((beat, index) => ({
      ...beat,
      startSec: index,
      endSec: index + 1,
    }))
  }
  const lastEnd = Math.max(...beats.map((beat) => beat.endSec), 1)
  if (lastEnd === duration) {
    return beats.map((beat, index) => ({
      ...beat,
      startSec: index === 0 ? 0 : beat.startSec,
      endSec: index === beats.length - 1 ? duration : beat.endSec,
    }))
  }
  const scaled = beats.map((beat, index) => {
    const startSec = Math.round((beat.startSec / lastEnd) * duration)
    const endSec = index === beats.length - 1 ? duration : Math.max(startSec + 1, Math.round((beat.endSec / lastEnd) * duration))
    return { ...beat, startSec, endSec: Math.min(duration, endSec) }
  })
  return scaled.map((beat, index) => {
    const prevEnd = index === 0 ? 0 : scaled[index - 1].endSec
    const startSec = Math.min(duration - 1, Math.max(prevEnd, beat.startSec))
    const endSec = index === scaled.length - 1 ? duration : Math.min(duration, Math.max(startSec + 1, beat.endSec))
    return { ...beat, startSec, endSec }
  })
}

export function createBeat(after: ShotBeat | undefined, durationSec: number): ShotBeat {
  const startSec = after ? after.endSec : 0
  const endSec = Math.min(Math.max(1, durationSec), startSec + 2)
  return {
    id: uid(),
    startSec,
    endSec: Math.max(startSec + 1, endSec),
    shotType: after?.shotType === '全景' ? '特写' : '中景',
    cameraMove: after?.cameraMove === '推镜' ? '静止' : '固定',
    action: '补一段新的具体画面动作',
    dialogue: '',
  }
}

function englishScale(value: string): string {
  const map: Record<string, string> = {
    特写: 'close-up',
    近景: 'medium close-up',
    中景: 'medium shot',
    全景: 'wide shot',
    远景: 'long shot',
    大远景: 'extreme wide shot',
    俯拍: 'high-angle shot',
    过肩: 'over-the-shoulder shot',
  }
  return map[value] || value
}

function englishMove(value: string): string {
  const map: Record<string, string> = {
    固定: 'static',
    静止: 'static hold',
    推镜: 'push-in',
    拉镜: 'pull back',
    摇镜: 'pan',
    移镜: 'truck',
    跟拍: 'tracking',
    跟镜: 'tracking',
    环绕: 'orbit',
    升降: 'crane',
    切镜: 'cut',
  }
  return map[value] || value
}

function formatDialogue(dialogue: string | undefined, language: BeatPromptLanguage): string {
  const value = (dialogue || '').trim()
  if (!value) return ''
  if (/无台词|仅环境音|no dialogue|ambient sound only/i.test(value) && !hasSpokenDialogue(value)) {
    return language === 'en' ? ' (no dialogue, ambient sound only)' : '（台词：无台词，仅环境音）'
  }
  const quoted = extractQuotedLine(value)
  if (language === 'en') {
    return quoted ? ` (dialogue: ${value})` : ` (dialogue: ${value})`
  }
  return `（台词：${value}）`
}

function formatAntiRush(dialogue: string | undefined, language: BeatPromptLanguage, shotHasDialogue: boolean): string {
  if (hasSpokenDialogue(dialogue)) {
    return language === 'en' ? `. ${ANTI_RUSH_EN}` : `。${ANTI_RUSH_ZH}`
  }
  if (shotHasDialogue) {
    return language === 'en' ? ' (no dialogue)' : '（无台词）'
  }
  return ''
}

export function buildBeatReferenceLine(context: BeatPromptContext = {}, language: BeatPromptLanguage = 'zh'): string {
  const names = (context.characterLabels ?? []).map((item) => item.trim()).filter(Boolean)
  const styleName = context.styleLabel?.trim() || context.visualStyle?.trim()
  const indexes = assignReferenceImageIndexes(context)
  const characterTokens = formatImageTokens(indexes.characterIndexes, language)
  const styleToken = indexes.styleIndex ? ` @image ${indexes.styleIndex}` : ''
  const sceneToken = indexes.sceneIndex ? ` @image ${indexes.sceneIndex}` : ''
  const sceneNote =
    context.sceneLabel !== undefined
      ? language === 'en'
        ? sceneToken
          ? `Scene strictly follows the scene reference image${sceneToken}'s layout and lighting`
          : "Scene strictly follows the scene reference image's layout and lighting"
        : `场景严格参考场景参考图${sceneToken}${sceneToken ? ' ' : ''}中的空间布局与光影`
      : ''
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

export function composeVideoPromptFromBeats(
  shot: Pick<Shot, 'beats' | 'durationSec' | 'audio' | 'scale' | 'cameraMove' | 'sceneDescription' | 'subtitle'>,
  context: BeatPromptContext = {},
  language: BeatPromptLanguage = 'zh',
): string {
  const beats = deriveBeatsFromShot(shot)
  const shotHasDialogue = beats.some((beat) => hasSpokenDialogue(beat.dialogue)) || hasSpokenDialogue(shot.subtitle)
  const lines = [buildBeatReferenceLine(context, language)]
  for (const beat of beats) {
    if (language === 'en') {
      lines.push(
        `${beat.startSec}-${beat.endSec}s｜${englishScale(beat.shotType)}｜${englishMove(beat.cameraMove)}: ${beat.action}${formatDialogue(beat.dialogue, 'en')}${formatAntiRush(beat.dialogue, 'en', shotHasDialogue)}`,
      )
    } else {
      lines.push(
        `${beat.startSec}-${beat.endSec}s｜${beat.shotType}｜${beat.cameraMove}：${beat.action}${formatDialogue(beat.dialogue, 'zh')}${formatAntiRush(beat.dialogue, 'zh', shotHasDialogue)}`,
      )
    }
  }
  lines.push(formatVideoPromptAudioLine(shot.audio, language))
  return lines.join('\n')
}

export function summarizeBeatBadges(beats: ShotBeat[] | undefined): { scales: string; moves: string } {
  const list = beats ?? []
  const scales = [...new Set(list.map((beat) => beat.shotType).filter(Boolean))]
  const moves = [...new Set(list.map((beat) => beat.cameraMove).filter(Boolean))]
  return {
    scales: scales.join(' → ') || '中景',
    moves: moves.join(' · ') || '固定',
  }
}

export function syncShotFromBeats<T extends Shot>(shot: T): T {
  const beats = deriveBeatsFromShot(shot)
  const first = beats[0]
  const dialogue = beats.map((beat) => beat.dialogue?.trim()).filter(Boolean).join('；')
  return {
    ...shot,
    beats,
    durationSec: Math.max(shot.durationSec, beats[beats.length - 1]?.endSec || shot.durationSec),
    scale: first ? mapBeatScale(first.shotType, shot.scale) : shot.scale,
    cameraMove: first ? mapBeatMove(first.cameraMove, shot.cameraMove) : shot.cameraMove,
    sceneDescription: shot.sceneDescription.trim() || beats.map((beat) => beat.action).join(' '),
    subtitle: dialogue || shot.subtitle,
  }
}

export function applyComposedVideoPrompts<T extends Shot>(shot: T, context: BeatPromptContext = {}): T {
  const synced = syncShotFromBeats(shot)
  return {
    ...synced,
    videoPrompt: composeVideoPromptFromBeats(synced, context, 'zh'),
    videoPromptEn: composeVideoPromptFromBeats(synced, context, 'en'),
  }
}

export function promptsMatchBeats(
  shot: Pick<Shot, 'videoPrompt' | 'videoPromptEn' | 'beats' | 'durationSec' | 'audio' | 'scale' | 'cameraMove' | 'sceneDescription' | 'subtitle'>,
  context: BeatPromptContext = {},
): boolean {
  return (
    shot.videoPrompt.trim() === composeVideoPromptFromBeats(shot, context, 'zh') &&
    (shot.videoPromptEn || '').trim() === composeVideoPromptFromBeats(shot, context, 'en')
  )
}

export function ensureAntiRushLine(text: string, language: BeatPromptLanguage, hasSpoken: boolean): string {
  if (!hasSpoken) return text
  const marker = language === 'en' ? ANTI_RUSH_EN : ANTI_RUSH_ZH
  if (text.includes(marker)) return text
  const trimmed = text.trim()
  return trimmed ? `${trimmed}\n${marker}` : marker
}

export function shouldRecomposeVideoPrompt(text: string, durationSec: number, audio?: string): boolean {
  const value = text.trim()
  if (!value) return true
  if (hasBoilerplateVideoPrompt(value)) return true
  if (/(?:^|[;\s])0-\d+s\s*:/.test(value) && !hasBeatPromptFormat(value, durationSec)) return true
  if (!hasBeatPromptFormat(value, durationSec)) return true
  if (!audioHasExplicitBgm(audio) && /(?:音效\/氛围：|Sound \/ atmosphere:)/.test(value) && !promptHasDefaultNoBgmLine(value)) {
    return true
  }
  return false
}
