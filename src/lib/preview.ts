import type { Shot, ShotImageSource } from '../types/storyboard'

export function hasPreviewImage(shot: Shot): boolean {
  return Boolean(shot.imageUrl)
}

export function previewStatusLabel(shot: Shot): string {
  if (!shot.imageUrl) return '构图占位'
  if (shot.imageSource === 'upload') return '已上传参考图'
  if (shot.imageSource === 'paste') return '已粘贴参考图'
  if (shot.imageSource === 'mock-gen') return '本地模拟示意'
  return shot.imageLabel || '已有预览图'
}

export function sourceLabel(source?: ShotImageSource): string {
  if (source === 'upload') return '本地上传'
  if (source === 'paste') return '剪贴板粘贴'
  if (source === 'mock-gen') return '本地模拟示意'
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
    shot.imageSource === 'upload' || shot.imageSource === 'paste' || shot.imageSource === 'mock-gen'
      ? shot.imageSource
      : undefined
  return {
    ...shot,
    imageUrl,
    imageSource: imageUrl ? imageSource : undefined,
    imageLabel: imageUrl && typeof shot.imageLabel === 'string' ? shot.imageLabel : undefined,
  }
}
