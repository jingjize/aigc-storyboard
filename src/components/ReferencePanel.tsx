import { useEffect, useRef, useState, type DragEvent } from 'react'
import type { CharacterRef, Idea, SceneRef, StyleRef } from '../types/storyboard'
import { uploadShotAsset } from '../lib/aiClient'
import { compressImageBlob } from '../lib/imagePreview'
import { ideaHasReferenceImages, MAX_CHARACTER_REFS, shouldAttachReferenceImages } from '../lib/referenceImages'

interface ReferencePanelProps {
  idea: Idea
  onChange: (updater: (idea: Idea) => Idea) => void
}

function uid(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export function ReferencePanel({ idea, onChange }: ReferencePanelProps) {
  const [open, setOpen] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState<{ src: string; label: string } | null>(null)
  const characterInputRef = useRef<HTMLInputElement>(null)
  const sceneInputRef = useRef<HTMLInputElement>(null)
  const styleInputRef = useRef<HTMLInputElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const ideaRef = useRef(idea)
  const onChangeRef = useRef(onChange)

  useEffect(() => {
    ideaRef.current = idea
    onChangeRef.current = onChange
  }, [idea, onChange])

  const persistImage = async (blob: Blob, assetId: string) => {
    const compressed = await compressImageBlob(blob)
    const persisted = await uploadShotAsset({ ideaId: ideaRef.current.id, shotId: assetId, dataUrl: compressed })
    return persisted ?? compressed
  }

  const addCharacterFiles = async (files: FileList | File[] | null) => {
    const list = files ? [...files].filter((file) => file.type.startsWith('image/')) : []
    if (!list.length) {
      setError('请选择图片文件。')
      return
    }
    const current = ideaRef.current.characterRefs ?? []
    const room = MAX_CHARACTER_REFS - current.length
    if (room <= 0) {
      setError('人物参考图最多 8 张。')
      return
    }
    try {
      setError(null)
      const added: CharacterRef[] = []
      for (const file of list.slice(0, room)) {
        const id = uid()
        const imageUrl = await persistImage(file, `char-${id}`)
        const label = `角色 ${current.length + added.length + 1}`
        added.push({ id, label, name: label, imageUrl })
      }
      onChangeRef.current((item) => {
        const characterRefs = [...(item.characterRefs ?? []), ...added]
        return {
          ...item,
          characterRefs,
          characterRefImage: characterRefs[0]?.imageUrl,
          attachReferenceImages: item.attachReferenceImages ?? true,
        }
      })
    } catch {
      setError('人物参考图处理失败，请换一张本地图片再试。')
    }
  }

  const setSceneFile = async (file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) {
      setError('请选择图片文件。')
      return
    }
    try {
      setError(null)
      const imageUrl = await persistImage(file, 'scene-ref')
      onChangeRef.current((item) => ({
        ...item,
        sceneRef: { imageUrl, label: item.sceneRef?.label || '场景' },
        attachReferenceImages: item.attachReferenceImages ?? true,
      }))
    } catch {
      setError('场景参考图处理失败，请换一张本地图片再试。')
    }
  }

  const setStyleFile = async (file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) {
      setError('请选择图片文件。')
      return
    }
    try {
      setError(null)
      const imageUrl = await persistImage(file, 'style-ref')
      onChangeRef.current((item) => ({
        ...item,
        styleRef: { imageUrl, label: item.styleRef?.label || '画面风格' },
        attachReferenceImages: item.attachReferenceImages ?? true,
      }))
    } catch {
      setError('画面风格参考图处理失败，请换一张本地图片再试。')
    }
  }

  useEffect(() => {
    const node = panelRef.current
    if (!node) return
    const onPaste = (event: ClipboardEvent) => {
      if (!node.contains(document.activeElement) && document.activeElement !== node) return
      const item = [...(event.clipboardData?.items ?? [])].find((entry) => entry.type.startsWith('image/'))
      const file = item?.getAsFile()
      if (!file) return
      event.preventDefault()
      const target = (event.target as HTMLElement | null)?.closest('[data-ref-slot]')
      const slot = target?.getAttribute('data-ref-slot')
      if (slot === 'style') {
        void setStyleFile(file)
        return
      }
      if (slot === 'scene') {
        void setSceneFile(file)
        return
      }
      void addCharacterFiles([file])
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])

  const characterRefs = idea.characterRefs ?? []
  const attach = shouldAttachReferenceImages(idea)
  const hasRefs = ideaHasReferenceImages(idea)

  return (
    <section ref={panelRef} tabIndex={0} className="border border-line bg-surface outline-none focus:border-accent">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <div>
          <h2 className="text-base text-ink">参考图设定</h2>
          <p className="text-xs text-muted">人物、场景与画面风格参考图会随点子保存，生图时可按需附带。</p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          className="border border-line px-3 py-1.5 text-xs text-muted hover:text-ink"
        >
          {open ? '折叠' : '展开'}
        </button>
      </div>

      {open && (
        <div className="space-y-4 border-t border-line px-4 py-4">
          <label className="flex items-center gap-2 text-sm text-ink">
            <input
              type="checkbox"
              checked={attach}
              disabled={!hasRefs}
              onChange={(event) =>
                onChange((item) => ({
                  ...item,
                  attachReferenceImages: event.target.checked,
                }))
              }
            />
            生图时附带参考图
          </label>

          <div className="grid gap-4 md:grid-cols-3">
            <div
              data-ref-slot="character"
              tabIndex={0}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event: DragEvent<HTMLDivElement>) => {
                event.preventDefault()
                void addCharacterFiles(event.dataTransfer.files)
              }}
              className="border border-line bg-[#fffaf2] p-3 outline-none focus:border-accent"
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="text-sm text-ink">人物参考图</h3>
                <button
                  type="button"
                  disabled={characterRefs.length >= MAX_CHARACTER_REFS}
                  onClick={() => characterInputRef.current?.click()}
                  className="border border-line px-2 py-1 text-[11px] text-accent hover:border-accent disabled:opacity-40"
                >
                  上传 / 粘贴
                </button>
              </div>
              {characterRefs.length === 0 ? (
                <p className="text-xs text-muted">最多 8 张。聚焦此栏后可 Ctrl/Cmd+V 粘贴。</p>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {characterRefs.map((item) => (
                    <div key={item.id} className="border border-line bg-surface p-2">
                      <button
                        type="button"
                        onClick={() => setPreview({ src: item.imageUrl, label: item.name || item.label })}
                        className="block aspect-video w-full overflow-hidden bg-[#120e0a]"
                      >
                        <img src={item.imageUrl} alt={item.name || item.label} className="h-full w-full object-cover" />
                      </button>
                      <input
                        value={item.name || item.label}
                        onChange={(event) =>
                          onChange((current) => ({
                            ...current,
                            characterRefs: (current.characterRefs ?? []).map((ref) =>
                              ref.id === item.id ? { ...ref, label: event.target.value, name: event.target.value } : ref,
                            ),
                          }))
                        }
                        className="mt-2 w-full border border-line px-2 py-1 text-xs text-ink focus:border-accent focus:outline-none"
                        aria-label="角色备注名"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          onChange((current) => ({
                            ...current,
                            characterRefs: (current.characterRefs ?? []).filter((ref) => ref.id !== item.id),
                            characterRefImage: (current.characterRefs ?? []).filter((ref) => ref.id !== item.id)[0]?.imageUrl,
                          }))
                        }
                        className="mt-1 text-[11px] text-red-800 hover:underline"
                      >
                        删除
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div
              data-ref-slot="scene"
              tabIndex={0}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event: DragEvent<HTMLDivElement>) => {
                event.preventDefault()
                void setSceneFile(event.dataTransfer.files[0])
              }}
              className="border border-line bg-[#fffaf2] p-3 outline-none focus:border-accent"
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="text-sm text-ink">场景参考图</h3>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => sceneInputRef.current?.click()}
                    className="border border-line px-2 py-1 text-[11px] text-accent hover:border-accent"
                  >
                    {idea.sceneRef ? '更换' : '上传 / 粘贴'}
                  </button>
                  {idea.sceneRef && (
                    <button
                      type="button"
                      onClick={() => onChange((item) => ({ ...item, sceneRef: null }))}
                      className="border border-line px-2 py-1 text-[11px] text-muted hover:text-ink"
                    >
                      清除
                    </button>
                  )}
                </div>
              </div>
              {idea.sceneRef ? (
                <div className="border border-line bg-surface p-2">
                  <button
                    type="button"
                    onClick={() =>
                      setPreview({ src: idea.sceneRef!.imageUrl, label: idea.sceneRef?.label || '场景' })
                    }
                    className="block aspect-video w-full overflow-hidden bg-[#120e0a]"
                  >
                    <img
                      src={idea.sceneRef.imageUrl}
                      alt={idea.sceneRef.label || '场景参考图'}
                      className="h-full w-full object-cover"
                    />
                  </button>
                  <input
                    value={idea.sceneRef.label ?? ''}
                    placeholder="场景备注，可选"
                    onChange={(event) =>
                      onChange((item) => ({
                        ...item,
                        sceneRef: item.sceneRef
                          ? ({ ...item.sceneRef, label: event.target.value } satisfies SceneRef)
                          : item.sceneRef,
                      }))
                    }
                    className="mt-2 w-full border border-line px-2 py-1 text-xs text-ink focus:border-accent focus:outline-none"
                    aria-label="场景备注名"
                  />
                </div>
              ) : (
                <p className="text-xs text-muted">可上传或粘贴一张场景参考图，用来稳住空间结构、陈设与光线。</p>
              )}
            </div>

            <div
              data-ref-slot="style"
              tabIndex={0}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event: DragEvent<HTMLDivElement>) => {
                event.preventDefault()
                void setStyleFile(event.dataTransfer.files[0])
              }}
              className="border border-line bg-[#fffaf2] p-3 outline-none focus:border-accent"
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="text-sm text-ink">画面风格参考图</h3>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => styleInputRef.current?.click()}
                    className="border border-line px-2 py-1 text-[11px] text-accent hover:border-accent"
                  >
                    {idea.styleRef ? '更换' : '上传 / 粘贴'}
                  </button>
                  {idea.styleRef && (
                    <button
                      type="button"
                      onClick={() => onChange((item) => ({ ...item, styleRef: null }))}
                      className="border border-line px-2 py-1 text-[11px] text-muted hover:text-ink"
                    >
                      清除
                    </button>
                  )}
                </div>
              </div>
              {idea.styleRef ? (
                <div className="border border-line bg-surface p-2">
                  <button
                    type="button"
                    onClick={() =>
                      setPreview({ src: idea.styleRef!.imageUrl, label: idea.styleRef?.label || '画面风格' })
                    }
                    className="block aspect-video w-full overflow-hidden bg-[#120e0a]"
                  >
                    <img
                      src={idea.styleRef.imageUrl}
                      alt={idea.styleRef.label || '画面风格参考图'}
                      className="h-full w-full object-cover"
                    />
                  </button>
                  <input
                    value={idea.styleRef.label ?? ''}
                    placeholder="风格备注，可选"
                    onChange={(event) =>
                      onChange((item) => ({
                        ...item,
                        styleRef: item.styleRef
                          ? ({ ...item.styleRef, label: event.target.value } satisfies StyleRef)
                          : item.styleRef,
                      }))
                    }
                    className="mt-2 w-full border border-line px-2 py-1 text-xs text-ink focus:border-accent focus:outline-none"
                    aria-label="风格备注名"
                  />
                </div>
              ) : (
                <p className="text-xs text-muted">可上传或粘贴一张风格参考图，用来稳住整体画风。</p>
              )}
            </div>
          </div>
          {error && (
            <p className="text-xs text-red-800" role="alert">
              {error}
            </p>
          )}
        </div>
      )}

      <input
        ref={characterInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(event) => {
          void addCharacterFiles(event.target.files)
          event.target.value = ''
        }}
      />
      <input
        ref={sceneInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          void setSceneFile(event.target.files?.[0])
          event.target.value = ''
        }}
      />
      <input
        ref={styleInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          void setStyleFile(event.target.files?.[0])
          event.target.value = ''
        }}
      />

      {preview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#241c14]/70 p-6"
          onClick={() => setPreview(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="参考图大图"
            className="w-full max-w-3xl overflow-hidden border border-line bg-surface"
            onClick={(event) => event.stopPropagation()}
          >
            <img src={preview.src} alt={preview.label} className="max-h-[70vh] w-full object-contain bg-[#120e0a]" />
            <div className="flex items-center justify-between px-4 py-3 text-sm">
              <span>{preview.label}</span>
              <button type="button" onClick={() => setPreview(null)} className="text-muted hover:text-ink">
                关闭
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
