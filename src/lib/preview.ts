import type { Shot, ShotImageSource } from '../types/storyboard'
import { normalizeBeats } from '../../shared/ai/shotBeats'

export function hasPreviewImage(shot: Shot): boolean {
  return Boolean(shot.imageUrl)
}

export function previewStatusLabel(shot: Shot): string {
  if (!shot.imageUrl) return '构图占位'
  if (shot.imageSource === 'upload') return '已上传参考图'
  if (shot.imageSource === 'paste') return '已粘贴参考图'
  if (shot.imageSource === 'mock-gen') return '本地模拟示意'
  if (shot.imageSource === 'ai-gen') return 'AI 生成'
  return shot.imageLabel || '已有预览图'
}

export function sourceLabel(source?: ShotImageSource): string {
  if (source === 'upload') return '本地上传'
  if (source === 'paste') return '剪贴板粘贴'
  if (source === 'mock-gen') return '本地模拟示意'
  if (source === 'ai-gen') return 'AI 生成'
  return '构图占位'
}

export function clearShotPreview(shot: Shot): Shot {
  const next = { ...shot }
  delete next.imageUrl
  delete next.imageSource
  delete next.imageLabel
  return next
}

export function normalizeShot(shot: Shot): Shot {
  const imageUrl = typeof shot.imageUrl === 'string' && shot.imageUrl ? shot.imageUrl : undefined
  const imageSource =
    shot.imageSource === 'upload' ||
    shot.imageSource === 'paste' ||
    shot.imageSource === 'mock-gen' ||
    shot.imageSource === 'ai-gen'
      ? shot.imageSource
      : undefined
  return {
    ...shot,
    imagePromptEn: typeof shot.imagePromptEn === 'string' && shot.imagePromptEn.trim() ? shot.imagePromptEn : undefined,
    videoPromptEn: typeof shot.videoPromptEn === 'string' && shot.videoPromptEn.trim() ? shot.videoPromptEn : undefined,
    audio: typeof shot.audio === 'string' && shot.audio.trim() ? shot.audio : undefined,
    durationSec: Math.max(1, Math.round(shot.durationSec) || 1),
    beats: normalizeBeats(shot.beats, Math.max(1, Math.round(shot.durationSec) || 1)).length
      ? normalizeBeats(shot.beats, Math.max(1, Math.round(shot.durationSec) || 1))
      : undefined,
    imageUrl,
    imageSource: imageUrl ? imageSource : undefined,
    imageLabel: imageUrl && typeof shot.imageLabel === 'string' ? shot.imageLabel : undefined,
    usePrevShotRef: typeof shot.usePrevShotRef === 'boolean' ? shot.usePrevShotRef : undefined,
  }
}
