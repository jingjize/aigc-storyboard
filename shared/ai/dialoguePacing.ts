export interface DialoguePacingResult {
  spokenChars: number
  recommendedDurationSec: number | null
  isTight: boolean
}

const NO_DIALOGUE_RE = /无台词|仅环境音|无对白|no dialogue|ambient sound only/i
const QUOTE_RE = /[“"「『](.+?)[”"」』]/
const SPEAKER_PREFIX_RE = /^[\u4e00-\u9fffA-Za-z0-9_·•]{1,16}[：:]/
const TIMECODE_RE = /^\d+\s*-\s*\d+\s*s\s*[:：]\s*/i
const LIPSYNC_PAREN_RE = /[（(][^）)]*(?:口型|语气|lip\s*sync|says|轻声|低声)[^）)]*[）)]/gi
const TRAILING_DIRECTION_RE = /[，,]\s*(?:口型与台词同步|语气更清楚|lip sync with the spoken line).*$/i

export function isNoDialogueText(text: string): boolean {
  const value = text.trim()
  if (!value) return true
  return NO_DIALOGUE_RE.test(value) && !QUOTE_RE.test(value)
}

export function extractSpokenText(text: string): string {
  const raw = (text || '').trim()
  if (!raw || isNoDialogueText(raw)) return ''
  const quoted = raw.match(QUOTE_RE)?.[1]?.trim()
  let spoken = quoted || raw
  spoken = spoken.replace(TIMECODE_RE, '')
  spoken = spoken.replace(SPEAKER_PREFIX_RE, '')
  spoken = spoken.replace(LIPSYNC_PAREN_RE, '')
  spoken = spoken.replace(TRAILING_DIRECTION_RE, '')
  spoken = spoken.replace(/^(?:旁白|角色|女主|男主)?(?:轻声|低声|大声)?说/, '')
  return spoken.trim()
}

export function countSpokenChars(text: string): number {
  const spoken = extractSpokenText(text)
  if (!spoken) return 0
  const cjk = spoken.match(/[\u4e00-\u9fff]/g)?.length ?? 0
  const englishWords = spoken.match(/[A-Za-z]+(?:'[A-Za-z]+)?/g)?.length ?? 0
  const numbers = spoken.match(/\d+/g)?.length ?? 0
  return cjk + englishWords + numbers
}

export function recommendedDurationForSpokenChars(spokenChars: number): number | null {
  if (!spokenChars) return null
  return Math.ceil(spokenChars / 3.5) + 1
}

export function analyzeDialoguePacing(text: string, durationSec: number): DialoguePacingResult {
  const spokenChars = countSpokenChars(text)
  const recommendedDurationSec = recommendedDurationForSpokenChars(spokenChars)
  const duration = Math.max(0, Number(durationSec) || 0)
  return {
    spokenChars,
    recommendedDurationSec,
    isTight: recommendedDurationSec != null && duration < recommendedDurationSec,
  }
}

export function formatDialoguePacingHint(result: DialoguePacingResult): string {
  if (!result.recommendedDurationSec) return ''
  return `台词约 ${result.spokenChars} 字，建议 ≥ ${result.recommendedDurationSec} 秒，否则可能说完前切画面`
}

export function planShotDialogue(shot: { dialogue?: string; dialogueIntent?: string } | null | undefined): string {
  const dialogue = shot?.dialogue?.trim()
  if (dialogue) return dialogue
  const intent = shot?.dialogueIntent?.trim()
  return intent || '无台词，仅环境音'
}

export const ANTI_RUSH_ZH = '说话段保持镜头对准说话人，完整说完本段台词后再切画面'
export const ANTI_RUSH_EN = 'Keep camera on the speaker until the line finishes before cutting'
