import { useEffect } from 'react'
import type { Shot, TemplatePreviewTint } from '../types/storyboard'
import { previewStatusLabel } from '../lib/preview'
import { CompositionPlaceholder } from './CompositionPlaceholder'

interface ShotLightboxProps {
  shots: Shot[]
  index: number
  visualStyle: string
  tags: string[]
  previewTint?: TemplatePreviewTint
  onClose: () => void
  onChangeIndex: (index: number) => void
}

export function ShotLightbox({
  shots,
  index,
  visualStyle,
  tags,
  previewTint,
  onClose,
  onChangeIndex,
}: ShotLightboxProps) {
  const shot = shots[index]
  const total = shots.length
  const canPrev = index > 0
  const canNext = index < total - 1

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
      if (event.key === 'ArrowLeft' && canPrev) {
        event.preventDefault()
        onChangeIndex(index - 1)
      }
      if (event.key === 'ArrowRight' && canNext) {
        event.preventDefault()
        onChangeIndex(index + 1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [canNext, canPrev, index, onChangeIndex, onClose])

  if (!shot) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#241c14]/70 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="分镜大图预览"
        className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden border border-line bg-surface shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
          <div>
            <p className="text-xs tracking-[0.16em] text-muted">分镜本翻页</p>
            <h2 className="text-lg text-ink">
              镜头 {index + 1} / {total}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!canPrev}
              onClick={() => onChangeIndex(index - 1)}
              className="bg-accent px-4 py-2 text-sm text-[#fff8ef] hover:bg-accent-dim disabled:opacity-35"
            >
              上一镜
            </button>
            <button
              type="button"
              disabled={!canNext}
              onClick={() => onChangeIndex(index + 1)}
              className="bg-accent px-4 py-2 text-sm text-[#fff8ef] hover:bg-accent-dim disabled:opacity-35"
            >
              下一镜
            </button>
            <button type="button" onClick={onClose} className="px-3 py-2 text-sm text-muted hover:text-ink">
              关闭
            </button>
          </div>
        </div>

        <div className="aspect-video bg-[#120e0a]">
          {shot.imageUrl ? (
            <img src={shot.imageUrl} alt={previewStatusLabel(shot)} className="h-full w-full object-contain" />
          ) : (
            <CompositionPlaceholder
              scale={shot.scale}
              cameraMove={shot.cameraMove}
              visualStyle={visualStyle}
              tags={tags}
              shotIndex={index}
              previewTint={previewTint}
            />
          )}
        </div>

        <div className="space-y-2 overflow-y-auto px-5 py-4 text-sm">
          <p className="text-muted">
            {shot.scale} · {shot.cameraMove} · {shot.durationSec}s · {previewStatusLabel(shot)}
          </p>
          <p className="leading-relaxed text-ink">{shot.sceneDescription || '暂无画面描述'}</p>
          <p className="text-muted">
            旁白 / 台词：<span className="text-ink">{shot.subtitle || '暂无旁白台词'}</span>
          </p>
          <p className="text-[11px] text-muted">可用键盘 ← / → 切换镜头，Esc 关闭。</p>
        </div>
      </div>
    </div>
  )
}
