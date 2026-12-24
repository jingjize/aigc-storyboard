export const DEFAULT_SFX_ZH = '环境音与动作音效'
export const DEFAULT_SFX_EN = 'ambient and action sound effects'

const EXPLICIT_BGM_PATTERN =
  /(?:\bBGM\b|背景音乐|配乐|soundtrack|background music|underscore)/i

const MUSIC_PHRASE_PATTERN =
  /(?:轻配乐|背景音乐|配乐进入|配乐|主旋律|旋律|钢琴|弦乐|鼓点|BGM|soundtrack|background music)/gi

export function userRequestedBgm(text: string | undefined): boolean {
  return EXPLICIT_BGM_PATTERN.test(text || '')
}

export function audioHasExplicitBgm(audio: string | undefined): boolean {
  return userRequestedBgm(audio)
}

export function stripBgmFromAudio(audio: string | undefined): string {
  const value = (audio || '').trim()
  if (!value) return ''
  return value
    .replace(MUSIC_PHRASE_PATTERN, ' ')
    .replace(/[，,、/|]+/g, '，')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[，,\s]+|[，,\s]+$/g, '')
    .trim()
}

export function sanitizeShotAudio(audio: string | undefined, allowBgm = false): string {
  const value = (audio || '').trim()
  if (allowBgm || audioHasExplicitBgm(value)) return value
  return stripBgmFromAudio(value) || DEFAULT_SFX_ZH
}

export function formatVideoPromptAudioLine(
  audio: string | undefined,
  language: 'zh' | 'en' = 'zh',
  allowBgm = false,
): string {
  const value = (audio || '').trim()
  if (allowBgm || audioHasExplicitBgm(value)) {
    const kept = value || (language === 'en' ? 'user-specified BGM' : '按用户要求保留配乐')
    return language === 'en' ? `Sound / atmosphere: ${kept}` : `音效/氛围：${kept}`
  }
  const sfx = stripBgmFromAudio(value) || (language === 'en' ? DEFAULT_SFX_EN : DEFAULT_SFX_ZH)
  return language === 'en' ? `No BGM, keep SFX: ${sfx}` : `无 BGM，保留音效：${sfx}`
}

export function promptHasDefaultNoBgmLine(text: string): boolean {
  return /无 BGM，保留音效：/.test(text) || /No BGM, keep SFX:/.test(text)
}
