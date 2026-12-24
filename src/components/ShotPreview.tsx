import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react'
import { composeExportPrompt, type PromptLanguage } from '../../shared/ai/promptCanon'
import type { Shot, TemplatePreviewTint } from '../types/storyboard'
import { fetchAiConfig, generateShotImage, uploadShotAsset, type GenerateImageReference } from '../lib/aiClient'
import { compressImageBlob, generateMockFrame } from '../lib/imagePreview'
import { clearShotPreview, previewStatusLabel } from '../lib/preview'
import { mergeGenerateReferences } from '../lib/referenceImages'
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
  onOpenLightbox: () => void
  attachReferenceImages: boolean
  referenceImages: GenerateImageReference[]
  promptLang: PromptLanguage
  prevShot?: Shot | null
}

export function ShotPreview({
  shot,
  index,
  ideaId,
  ideaTitle,
  visualStyle,
  tags,
  previewTint,
  onChange,
  onOpenLightbox,
  attachReferenceImages,
  referenceImages,
  promptLang,
  prevShot,
}: ShotPreviewProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const shotRef = useRef(shot)
  const onChangeRef = useRef(onChange)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [hint, setHint] = useState<string | null>(null)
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

      const sceneRef = referenceImages.find((item) => item.kind === 'scene')
      const generateRefs = mergeGenerateReferences(
        attachReferenceImages ? referenceImages : [],
        prevShot,
        Boolean(shotRef.current.usePrevShotRef),
      )
      let prompt = composeExportPrompt(
        'image',
        shotRef.current,
        {
          visualStyle,
          characterLabels: referenceImages
            .filter((item) => item.kind === 'character')
            .map((item) => item.label || '')
            .filter(Boolean),
          styleLabel: referenceImages.find((item) => item.kind === 'style')?.label,
          sceneLabel: sceneRef ? sceneRef.label || '场景' : undefined,
        },
        promptLang,
      )
      if (generateRefs.some((item) => item.kind === 'prev-shot') && !prompt.includes('延续上一镜')) {
        prompt = `${prompt}${promptLang === 'en' ? '. Continue the previous shot wardrobe, set dressing, and lighting.' : '。画面延续上一镜的人物穿搭、场景陈设与光线连续性'}`
      }
      const generated = await generateShotImage(prompt, {
        ideaId,
        shotId: shotRef.current.id,
        attachReferenceImages: generateRefs.length > 0,
        referenceImages: generateRefs,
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
      setHint(generated.warning ? `已写入真实生图结果。${generated.warning}` : '已写入真实生图结果。')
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
            onClick={onOpenLightbox}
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
          {index > 0 && (
            <label
              className={`flex items-start gap-2 text-[10px] leading-relaxed ${
                prevShot?.imageUrl ? 'text-ink' : 'text-muted'
              }`}
              data-prev-shot-ref=""
            >
              <input
                type="checkbox"
                className="mt-0.5"
                checked={Boolean(shot.usePrevShotRef) && Boolean(prevShot?.imageUrl)}
                disabled={!prevShot?.imageUrl}
                onChange={(event) => onChange({ ...shot, usePrevShotRef: event.target.checked })}
              />
              <span className="min-w-0">
                <span className="flex items-center gap-1.5">
                  参考上一镜
                  {prevShot?.imageUrl && (
                    <img
                      src={prevShot.imageUrl}
                      alt={`第 ${index} 镜画面`}
                      className="h-5 w-8 border border-line object-cover"
                    />
                  )}
                </span>
                <span className="block text-muted">
                  {prevShot?.imageUrl
                    ? shot.usePrevShotRef
                      ? `将携带第 ${index} 镜画面`
                      : `上一镜已有画面，勾选后生图会带入第 ${index} 镜`
                    : '需先有上一镜画面'}
                </span>
              </span>
            </label>
          )}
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

    </div>
  )
}
