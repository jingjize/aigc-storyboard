import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react'
import type { Shot, TemplatePreviewTint } from '../types/storyboard'
import { fetchAiConfig, generateShotImage, uploadShotAsset } from '../lib/aiClient'
import { compressImageBlob, generateMockFrame } from '../lib/imagePreview'
import { clearShotPreview, previewStatusLabel } from '../lib/preview'
import { CompositionPlaceholder } from './CompositionPlaceholder'

interface ShotPreviewProps {
  shot: Shot
  index: number
  ideaId: string
  ideaTitle: string
  visualStyle: string
  tags: string[]
  previewTint?: TemplatePreviewTint
  onChange: (shot: Shot) => void
}

export function ShotPreview({ shot, index, ideaId, ideaTitle, visualStyle, tags, previewTint, onChange }: ShotPreviewProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const shotRef = useRef(shot)
  const onChangeRef = useRef(onChange)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [hint, setHint] = useState<string | null>(null)
  const [lightbox, setLightbox] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    shotRef.current = shot
    onChangeRef.current = onChange
  }, [shot, onChange])

  useEffect(() => {
    if (!hint) return
    const timer = window.setTimeout(() => setHint(null), 3200)
    return () => window.clearTimeout(timer)
  }, [hint])

  useEffect(() => {
    if (!lightbox) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLightbox(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [lightbox])

  const applyImage = useCallback(
    async (blob: Blob, source: 'upload' | 'paste') => {
      try {
        setError(null)
        const compressed = await compressImageBlob(blob)
        const persisted = await uploadShotAsset({ ideaId, shotId: shotRef.current.id, dataUrl: compressed })
        const imageUrl = persisted ?? compressed
        onChangeRef.current({
          ...shotRef.current,
          imageUrl,
          imageSource: source,
          imageLabel: source === 'upload' ? '已上传参考图' : '已粘贴参考图',
        })
        setHint(source === 'upload' ? '参考图已压缩并写入该镜头' : '已粘贴剪贴板图片')
      } catch {
        setError('图片处理失败，请换一张本地图片再试。')
      }
    },
    [ideaId],
  )

  useEffect(() => {
    if (!hovered && !focused) return
    const onPaste = (event: globalThis.ClipboardEvent) => {
      const item = [...(event.clipboardData?.items ?? [])].find((entry) => entry.type.startsWith('image/'))
      if (!item) return
      event.preventDefault()
      const file = item.getAsFile()
      if (file) void applyImage(file, 'paste')
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [hovered, focused, applyImage])

  const handleFiles = async (files: FileList | null, source: 'upload' | 'paste') => {
    const file = files?.[0]
    if (!file || !file.type.startsWith('image/')) {
      setError('请选择图片文件。')
      return
    }
    await applyImage(file, source)
  }

  const handleDrop = async (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    await handleFiles(event.dataTransfer.files, 'upload')
  }

  const applyMockFrame = () => {
    const imageUrl = generateMockFrame({
      title: ideaTitle,
      scale: shotRef.current.scale,
      cameraMove: shotRef.current.cameraMove,
      visualStyle,
      tags,
      shotIndex: index,
      previewTint,
    })
    onChangeRef.current({
      ...shotRef.current,
      imageUrl,
      imageSource: 'mock-gen',
      imageLabel: '本地模拟示意 · 未接生图 API',
    })
    setHint('已生成本地示意帧。')
  }

  const generateFrame = async (mode: 'auto' | 'mock' = 'auto') => {
    setGenerating(true)
    setError(null)
    try {
      if (mode === 'mock') {
        applyMockFrame()
        return
      }

      const config = await fetchAiConfig()
      if (!config?.image.configured) {
        applyMockFrame()
        setHint('未配置生图 Key，已使用本地模拟示意。')
        return
      }

      const generated = await generateShotImage(shotRef.current.imagePrompt, {
        ideaId,
        shotId: shotRef.current.id,
      })
      const imageUrl = generated.imageUrl.startsWith('/api/assets/')
        ? generated.imageUrl
        : await compressImageBlob(await (await fetch(generated.imageUrl)).blob())
      onChangeRef.current({
        ...shotRef.current,
        imageUrl,
        imageSource: 'ai-gen',
        imageLabel: 'AI 生成',
      })
      setHint('已写入真实生图结果。')
    } catch (err) {
      const message = err instanceof Error ? err.message : '生图失败'
      setError(message)
    } finally {
      setGenerating(false)
    }
  }

  const hasImage = Boolean(shot.imageUrl)

  return (
    <div className="w-full md:w-[320px] md:shrink-0">
      <div
        tabIndex={0}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onDragOver={(event) => event.preventDefault()}
        onDrop={handleDrop}
        className="overflow-hidden border border-line bg-[#fffaf2] outline-none focus:border-accent"
      >
        <div className="relative aspect-video w-full overflow-hidden bg-[#120e0a]">
          <button
            type="button"
            onClick={() => setLightbox(true)}
            className="block h-full w-full"
            aria-label="放大预览"
          >
            {hasImage ? (
              <img src={shot.imageUrl} alt={previewStatusLabel(shot)} className="h-full w-full object-cover" />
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
          </button>
          {generating && (
            <span className="absolute inset-0 flex items-center justify-center bg-black/55 text-xs text-[#fff8ef]">
              正在生成分镜图…
            </span>
          )}
        </div>

        <div className="space-y-2 p-2">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="border border-line px-2 py-1 text-[10px] text-muted hover:text-ink"
            >
              上传参考图
            </button>
            <button
              type="button"
              disabled={generating}
              onClick={() => void generateFrame('auto')}
              className="border border-line px-2 py-1 text-[10px] text-accent hover:border-accent disabled:opacity-50"
            >
              {hasImage ? '重新生成' : '生成分镜图'}
            </button>
            {hasImage && (
              <>
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="border border-line px-2 py-1 text-[10px] text-muted hover:text-ink"
                >
                  更换
                </button>
                <button
                  type="button"
                  onClick={() => onChange(clearShotPreview(shot))}
                  className="border border-line px-2 py-1 text-[10px] text-muted hover:text-ink"
                >
                  清除
                </button>
              </>
            )}
          </div>
          <p className="text-[10px] leading-relaxed text-muted">
            {previewStatusLabel(shot)}
            {(hovered || focused) && ' · 聚焦或悬停后可 Ctrl/Cmd+V 粘贴图片'}
          </p>
          {hint && <p className="text-[10px] text-accent">{hint}</p>}
          {error && (
            <div className="space-y-1">
              <p className="text-[10px] text-red-800" role="alert">
                {error}
              </p>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={generating}
                  onClick={() => void generateFrame('auto')}
                  className="border border-line px-2 py-1 text-[10px] text-accent hover:border-accent disabled:opacity-50"
                >
                  重试
                </button>
                <button
                  type="button"
                  disabled={generating}
                  onClick={() => void generateFrame('mock')}
                  className="border border-line px-2 py-1 text-[10px] text-muted hover:text-ink disabled:opacity-50"
                >
                  改用本地示意
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          void handleFiles(event.target.files, 'upload')
          event.target.value = ''
        }}
      />

      {lightbox && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-6"
          onClick={() => setLightbox(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="画面预览放大"
            className="w-full max-w-4xl overflow-hidden border border-line bg-surface"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="aspect-video bg-workspace">
              {hasImage ? (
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
            <div className="flex items-center justify-between px-4 py-3 text-xs text-muted">
              <span>
                镜头 {index + 1} · {previewStatusLabel(shot)}
              </span>
              <button type="button" onClick={() => setLightbox(false)} className="text-ink hover:text-accent">
                关闭
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
