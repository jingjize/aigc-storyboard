import { useEffect, useRef, useState, type FormEvent } from 'react'
import { analyzeDialoguePacing, formatDialoguePacingHint, planShotDialogue } from '../../shared/ai/dialoguePacing'
import { resizeStoryboardPlan } from '../../shared/ai/planStoryboard'
import { completeSynopsisWithFallback, planStoryboardWithFallback, uploadShotAsset } from '../lib/aiClient'
import { compressImageBlob } from '../lib/imagePreview'
import { MAX_CHARACTER_REFS } from '../lib/referenceImages'
import { listTemplates } from '../lib/templates'
import type { CharacterRef, IdeaTag, NewIdeaForm, SceneRef, StoryboardPlan, StoryboardPlanShot, StyleTemplate } from '../types/storyboard'

const TAGS: IdeaTag[] = ['短视频', 'ACG', 'MV']
const STYLE_PRESETS = ['日系赛璐璐', '电影胶片', '3D 盲盒', '赛博朋克', '写实棚拍']
const SHOT_COUNT_PRESETS = [1, 3, 4, 5, 6, 8, 10, 12]
const DURATION_PRESETS = [1, 15, 30, 45, 60]

function clampShotCount(value: number, fallback = 5): number {
  if (!Number.isFinite(value)) return fallback
  return Math.max(1, Math.min(12, Math.round(value)))
}

function clampDuration(value: number, shotCount: number, fallback = 30): number {
  if (!Number.isFinite(value)) return Math.max(shotCount, fallback)
  return Math.max(shotCount, Math.max(1, Math.round(value)))
}
const DRAFT_IDEA_ID = 'draft-new-idea'

interface NewIdeaModalProps {
  open: boolean
  generating: boolean
  error?: string | null
  templates: StyleTemplate[]
  initialTemplateId?: string
  onClose: () => void
  onSubmit: (form: NewIdeaForm) => void
}

interface DraftCharacterRef {
  id: string
  name: string
  imageUrl: string
  note: string
}

function uid(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function toCharacterRefs(cards: DraftCharacterRef[]): CharacterRef[] {
  return cards
    .filter((item) => item.imageUrl)
    .map((item, index) => {
      const name = item.name.trim() || `角色 ${index + 1}`
      return {
        id: item.id,
        name,
        label: name,
        imageUrl: item.imageUrl,
        note: item.note.trim() || undefined,
      }
    })
}

function toSceneRef(imageUrl: string, note: string): SceneRef | undefined {
  const url = imageUrl.trim()
  if (!url) return undefined
  const label = note.trim()
  return label ? { imageUrl: url, label } : { imageUrl: url }
}

export function NewIdeaModal({
  open,
  generating,
  error,
  templates,
  initialTemplateId,
  onClose,
  onSubmit,
}: NewIdeaModalProps) {
  const allTemplates = listTemplates(templates)
  const preset = initialTemplateId ? allTemplates.find((item) => item.id === initialTemplateId) : undefined
  const [step, setStep] = useState<1 | 2>(1)
  const [concept, setConcept] = useState('')
  const [title, setTitle] = useState('')
  const [tags, setTags] = useState<IdeaTag[]>(preset ? [...preset.defaultTags] : ['短视频'])
  const [visualStyle, setVisualStyle] = useState(preset?.visualStyle ?? '日系赛璐璐')
  const [targetDurationSec, setTargetDurationSec] = useState(preset?.defaultDurationSec ?? 45)
  const [shotCount, setShotCount] = useState(5)
  const [shotCountInput, setShotCountInput] = useState('5')
  const [durationInput, setDurationInput] = useState(String(preset?.defaultDurationSec ?? 45))
  const [characterNotes, setCharacterNotes] = useState('')
  const [styleNotes, setStyleNotes] = useState('')
  const [characterCards, setCharacterCards] = useState<DraftCharacterRef[]>([])
  const [sceneImageUrl, setSceneImageUrl] = useState('')
  const [sceneNote, setSceneNote] = useState('')
  const [templateId, setTemplateId] = useState<string | undefined>(preset?.id)
  const [plan, setPlan] = useState<StoryboardPlan | null>(null)
  const [planDurationInputs, setPlanDurationInputs] = useState<Record<number, string>>({})
  const [planning, setPlanning] = useState(false)
  const [completing, setCompleting] = useState(false)
  const [planError, setPlanError] = useState<string | null>(null)
  const [synopsisHint, setSynopsisHint] = useState<string | null>(null)
  const [refError, setRefError] = useState<string | null>(null)
  const conceptRef = useRef<HTMLTextAreaElement>(null)
  const characterInputRef = useRef<HTMLInputElement>(null)
  const replaceInputRef = useRef<HTMLInputElement>(null)
  const replaceIdRef = useRef<string | null>(null)
  const characterSectionRef = useRef<HTMLElement>(null)
  const sceneInputRef = useRef<HTMLInputElement>(null)
  const sceneSectionRef = useRef<HTMLElement>(null)
  const busy = generating || planning || completing

  useEffect(() => {
    if (!open) return
    const nextPreset = initialTemplateId ? listTemplates(templates).find((item) => item.id === initialTemplateId) : undefined
    setStep(1)
    setConcept('')
    setTitle('')
    setTags(nextPreset ? [...nextPreset.defaultTags] : ['短视频'])
    setVisualStyle(nextPreset?.visualStyle ?? '日系赛璐璐')
    setTargetDurationSec(nextPreset?.defaultDurationSec ?? 45)
    setDurationInput(String(nextPreset?.defaultDurationSec ?? 45))
    setShotCount(5)
    setShotCountInput('5')
    setCharacterNotes('')
    setStyleNotes('')
    setCharacterCards([])
    setSceneImageUrl('')
    setSceneNote('')
    setTemplateId(nextPreset?.id)
    setPlan(null)
    setPlanDurationInputs({})
    setPlanning(false)
    setCompleting(false)
    setPlanError(null)
    setSynopsisHint(null)
    setRefError(null)
  }, [open, initialTemplateId])

  useEffect(() => {
    if (!plan) {
      setPlanDurationInputs({})
      return
    }
    setPlanDurationInputs(Object.fromEntries(plan.shots.map((shot, index) => [index, String(shot.durationSec)])))
  }, [plan])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, busy, onClose])

  useEffect(() => {
    if (!open || step !== 1) return
    const onPaste = (event: ClipboardEvent) => {
      const section = characterSectionRef.current
      if (!section) return
      if (!section.contains(document.activeElement) && document.activeElement !== section) return
      const item = [...(event.clipboardData?.items ?? [])].find((entry) => entry.type.startsWith('image/'))
      const file = item?.getAsFile()
      if (!file) return
      event.preventDefault()
      void addCharacterFiles([file])
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [open, step, characterCards.length])

  useEffect(() => {
    if (!open || step !== 1) return
    const onPaste = (event: ClipboardEvent) => {
      const section = sceneSectionRef.current
      if (!section) return
      if (!section.contains(document.activeElement) && document.activeElement !== section) return
      const item = [...(event.clipboardData?.items ?? [])].find((entry) => entry.type.startsWith('image/'))
      const file = item?.getAsFile()
      if (!file) return
      event.preventDefault()
      void setSceneFile(file)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [open, step])

  if (!open) return null

  const persistImage = async (blob: Blob, assetId: string) => {
    const compressed = await compressImageBlob(blob)
    const persisted = await uploadShotAsset({ ideaId: DRAFT_IDEA_ID, shotId: assetId, dataUrl: compressed })
    return persisted ?? compressed
  }

  const addCharacterFiles = async (files: FileList | File[] | null) => {
    const list = files ? [...files].filter((file) => file.type.startsWith('image/')) : []
    if (!list.length) {
      setRefError('请选择图片文件。')
      return
    }
    const room = MAX_CHARACTER_REFS - characterCards.length
    if (room <= 0) {
      setRefError('人物参考图最多 8 张。')
      return
    }
    try {
      setRefError(null)
      const added: DraftCharacterRef[] = []
      for (const file of list.slice(0, room)) {
        const id = uid()
        const imageUrl = await persistImage(file, `char-${id}`)
        added.push({ id, name: '', imageUrl, note: '' })
      }
      setCharacterCards((current) => [...current, ...added])
    } catch {
      setRefError('人物参考图处理失败，请换一张本地图片再试。')
    }
  }

  const replaceCharacterFile = async (id: string, file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) {
      setRefError('请选择图片文件。')
      return
    }
    try {
      setRefError(null)
      const imageUrl = await persistImage(file, `char-${id}`)
      setCharacterCards((current) => current.map((item) => (item.id === id ? { ...item, imageUrl } : item)))
    } catch {
      setRefError('替换人物参考图失败，请换一张本地图片再试。')
    }
  }

  const setSceneFile = async (file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) {
      setRefError('请选择图片文件。')
      return
    }
    try {
      setRefError(null)
      const imageUrl = await persistImage(file, 'scene-ref')
      setSceneImageUrl(imageUrl)
    } catch {
      setRefError('场景参考图处理失败，请换一张本地图片再试。')
    }
  }

  const insertCharacterName = (name: string) => {
    const value = name.trim()
    if (!value) return
    const textarea = conceptRef.current
    const start = textarea?.selectionStart ?? concept.length
    const end = textarea?.selectionEnd ?? concept.length
    const next = `${concept.slice(0, start)}${value}${concept.slice(end)}`
    setConcept(next)
    requestAnimationFrame(() => {
      const node = conceptRef.current
      if (!node) return
      const cursor = start + value.length
      node.focus()
      node.setSelectionRange(cursor, cursor)
    })
  }

  const applyTemplate = (template: StyleTemplate | null) => {
    if (!template) {
      setTemplateId(undefined)
      return
    }
    setTemplateId(template.id)
    setTags([...template.defaultTags])
    setVisualStyle(template.visualStyle)
    setTargetDurationSec(template.defaultDurationSec)
  }

  const toggleTag = (tag: IdeaTag) => {
    setTags((prev) =>
      prev.includes(tag) ? (prev.length > 1 ? prev.filter((item) => item !== tag) : prev) : [...prev, tag],
    )
  }

  const requestCompleteSynopsis = async () => {
    const refs = toCharacterRefs(characterCards)
    const sceneRef = toSceneRef(sceneImageUrl, sceneNote)
    if (!concept.trim() && !refs.length && !characterNotes.trim() && !sceneRef && !sceneNote.trim()) {
      setPlanError('请先写下灵感、指定角色名、上传人物参考图或场景参考图。')
      return
    }
    setCompleting(true)
    setPlanError(null)
    setSynopsisHint(null)
    try {
      const result = await completeSynopsisWithFallback({
        concept,
        title,
        tags,
        visualStyle,
        characterNotes,
        characterRefs: refs,
        sceneRef: sceneRef ?? (sceneNote.trim() ? { imageUrl: '', label: sceneNote.trim() } : undefined),
      })
      setConcept(result.synopsis)
      if (!title.trim() && result.title) setTitle(result.title)
      setSynopsisHint(result.warning || (result.mode === 'text' ? '已用角色设定文本模式补全梗概。' : null))
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : '补全故事梗概失败')
    } finally {
      setCompleting(false)
    }
  }

  const requestPlan = async () => {
    if (!concept.trim()) {
      setPlanError('请先写下创意想法或故事梗概。')
      return
    }
    const nextCount = clampShotCount(Number(shotCountInput), shotCount)
    const nextDuration = clampDuration(Number(durationInput), nextCount, targetDurationSec)
    setShotCount(nextCount)
    setShotCountInput(String(nextCount))
    setTargetDurationSec(nextDuration)
    setDurationInput(String(nextDuration))
    setPlanning(true)
    setPlanError(null)
    try {
      const refs = toCharacterRefs(characterCards)
      const result = await planStoryboardWithFallback({
        title,
        tags,
        visualStyle,
        targetDurationSec: nextDuration,
        concept,
        shotCount: nextCount,
        characterNotes,
        styleNotes,
        characterRefs: refs,
        sceneRef: toSceneRef(sceneImageUrl, sceneNote),
      })
      const nextPlan = resizeStoryboardPlan(result.plan, nextCount, nextDuration)
      setPlan(nextPlan)
      setTitle((current) => current.trim() || nextPlan.title)
      setVisualStyle(nextPlan.visualStyle || visualStyle)
      setShotCount(nextPlan.shotCount)
      setShotCountInput(String(nextPlan.shotCount))
      setTargetDurationSec(nextPlan.targetDurationSec)
      setDurationInput(String(nextPlan.targetDurationSec))
      setStep(2)
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : '获取分镜建议失败')
    } finally {
      setPlanning(false)
    }
  }

  const updatePlanShot = (index: number, partial: Partial<StoryboardPlanShot>) => {
    setPlan((current) => {
      if (!current) return current
      return {
        ...current,
        shots: current.shots.map((shot, shotIndex) => (shotIndex === index ? { ...shot, ...partial } : shot)),
      }
    })
  }

  const applyShotCount = (nextCount: number) => {
    const count = clampShotCount(nextCount, shotCount)
    setShotCount(count)
    setShotCountInput(String(count))
    setPlan((current) => (current ? resizeStoryboardPlan(current, count, targetDurationSec) : current))
  }

  const applyDuration = (nextDuration: number) => {
    const duration = clampDuration(nextDuration, shotCount, targetDurationSec)
    setTargetDurationSec(duration)
    setDurationInput(String(duration))
    setPlan((current) => (current ? resizeStoryboardPlan(current, shotCount, duration) : current))
  }

  const commitShotCountInput = () => {
    applyShotCount(Number(shotCountInput))
  }

  const commitDurationInput = () => {
    applyDuration(Number(durationInput))
  }

  const removePlanShot = (index: number) => {
    setPlan((current) => {
      if (!current || current.shots.length <= 1) return current
      const remaining = current.shots.filter((_, shotIndex) => shotIndex !== index)
      const next = resizeStoryboardPlan({ ...current, shots: remaining }, remaining.length, targetDurationSec)
      setShotCount(next.shotCount)
      setShotCountInput(String(next.shotCount))
      return next
    })
  }

  const setPlanDuration = (index: number, durationSec: number) => {
    setPlan((current) => {
      if (!current) return current
      const shots = current.shots.map((shot, shotIndex) => (shotIndex === index ? { ...shot, durationSec } : shot))
      const targetDurationSec = Math.max(shots.length, shots.reduce((sum, shot) => sum + shot.durationSec, 0))
      setTargetDurationSec(targetDurationSec)
      setDurationInput(String(targetDurationSec))
      return { ...current, shots, targetDurationSec, shotCount: shots.length }
    })
  }

  const alignAllDurationsToDialogue = () => {
    setPlan((current) => {
      if (!current) return current
      const shots = current.shots.map((shot) => {
        const pacing = analyzeDialoguePacing(planShotDialogue(shot), shot.durationSec)
        if (!pacing.recommendedDurationSec || !pacing.isTight) return shot
        return { ...shot, durationSec: pacing.recommendedDurationSec }
      })
      const targetDurationSec = Math.max(shots.length, shots.reduce((sum, shot) => sum + shot.durationSec, 0))
      setTargetDurationSec(targetDurationSec)
      setDurationInput(String(targetDurationSec))
      setPlanDurationInputs(Object.fromEntries(shots.map((shot, index) => [index, String(shot.durationSec)])))
      return { ...current, shots, targetDurationSec, shotCount: shots.length }
    })
  }

  const handleGenerate = (event: FormEvent) => {
    event.preventDefault()
    if (!plan) return
    const shots = plan.shots.map((shot, index) => {
      const durationSec = Math.max(1, Math.round(Number(planDurationInputs[index])) || shot.durationSec || 1)
      const dialogue = planShotDialogue(shot)
      return { ...shot, durationSec, dialogue, dialogueIntent: dialogue }
    })
    const nextCount = shots.length
    const nextDuration = Math.max(nextCount, shots.reduce((sum, shot) => sum + shot.durationSec, 0))
    onSubmit({
      title: title.trim() || plan.title,
      tags,
      visualStyle,
      targetDurationSec: nextDuration,
      templateId,
      concept,
      shotCount: nextCount,
      characterNotes,
      styleNotes,
      characterRefs: toCharacterRefs(characterCards),
      sceneRef: toSceneRef(sceneImageUrl, sceneNote),
      plan: { ...plan, shots, shotCount: nextCount, targetDurationSec: nextDuration },
    })
  }

  const namedCards = characterCards.filter((item) => item.name.trim() || item.imageUrl)

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#241c14]/45 p-4"
      onClick={() => {
        if (!busy) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-idea-title"
        className="max-h-[92vh] w-full max-w-3xl overflow-y-auto border border-line bg-surface p-6 shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="new-idea-title" className="text-xl text-ink">
          新建点子
        </h2>
        <p className="mt-1 text-sm text-muted">
          {step === 1
            ? '可先上传人物参考图和场景参考图，再写灵感或让 AI 结合参考图补全故事梗概。'
            : '确认或微调 AI 分镜建议后，再按方案生成完整分镜并保存。'}
        </p>
        <p className="mt-2 text-xs tracking-[0.16em] text-accent">{step === 1 ? '第 1 步 · 写想法' : '第 2 步 · 看建议'}</p>

        {step === 1 ? (
          <form
            onSubmit={(event) => {
              event.preventDefault()
              void requestPlan()
            }}
            className="mt-5 space-y-4"
          >
            <fieldset>
              <legend className="text-xs text-muted">风格模板</legend>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => applyTemplate(null)}
                  className={`border px-2 py-2 text-left text-xs transition ${
                    !templateId ? 'border-accent bg-[#fff8ef] text-ink' : 'border-line text-muted hover:text-ink'
                  }`}
                >
                  不使用模板
                </button>
                {allTemplates.map((template) => (
                  <button
                    key={template.id}
                    type="button"
                    onClick={() => applyTemplate(template)}
                    className={`border px-2 py-2 text-left transition ${
                      templateId === template.id ? 'border-accent bg-[#fff8ef]' : 'border-line hover:border-accent/50'
                    }`}
                  >
                    <span
                      className="mb-1 block h-2 w-full"
                      style={{
                        background: `linear-gradient(90deg, ${template.previewTint.bg}, ${template.previewTint.accent})`,
                      }}
                    />
                    <span className="block text-xs text-ink">{template.name}</span>
                    <span className="block text-[10px] text-muted">{template.subtitle}</span>
                  </button>
                ))}
              </div>
            </fieldset>

            <section
              ref={characterSectionRef}
              tabIndex={0}
              className="border border-line bg-[#fffaf2] p-3 outline-none focus:border-accent"
              aria-label="人物参考图"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted">人物参考图（可指定角色）</p>
                <button
                  type="button"
                  disabled={characterCards.length >= MAX_CHARACTER_REFS}
                  onClick={() => characterInputRef.current?.click()}
                  className="border border-line px-2 py-1 text-[11px] text-accent hover:border-accent disabled:opacity-40"
                >
                  上传 / 粘贴
                </button>
              </div>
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
                ref={replaceInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(event) => {
                  const id = replaceIdRef.current
                  if (id) void replaceCharacterFile(id, event.target.files?.[0])
                  event.target.value = ''
                }}
              />
              {characterCards.length === 0 ? (
                <p className="mt-2 text-xs text-muted">点击上传，或聚焦此栏后 Ctrl/Cmd+V 粘贴。每张图可填写角色名。</p>
              ) : (
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {characterCards.map((item, index) => (
                    <article key={item.id} className="border border-line bg-surface p-2">
                      <div className="flex gap-2">
                        <img
                          src={item.imageUrl}
                          alt={item.name.trim() || `角色 ${index + 1}`}
                          className="h-16 w-16 shrink-0 object-cover"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <input
                            value={item.name}
                            onChange={(event) =>
                              setCharacterCards((current) =>
                                current.map((card) => (card.id === item.id ? { ...card, name: event.target.value } : card)),
                              )
                            }
                            placeholder="角色名，如 小咕嘎 / 女主"
                            className="w-full border border-line px-2 py-1 text-xs text-ink focus:border-accent focus:outline-none"
                            aria-label={`角色 ${index + 1} 名称`}
                          />
                          <input
                            value={item.note}
                            onChange={(event) =>
                              setCharacterCards((current) =>
                                current.map((card) => (card.id === item.id ? { ...card, note: event.target.value } : card)),
                              )
                            }
                            placeholder="可选：一句话身份/特征"
                            className="w-full border border-line px-2 py-1 text-xs text-ink focus:border-accent focus:outline-none"
                            aria-label={`角色 ${index + 1} 备注`}
                          />
                        </div>
                      </div>
                      <div className="mt-2 flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            replaceIdRef.current = item.id
                            replaceInputRef.current?.click()
                          }}
                          className="text-[11px] text-accent hover:underline"
                        >
                          替换
                        </button>
                        <button
                          type="button"
                          onClick={() => setCharacterCards((current) => current.filter((card) => card.id !== item.id))}
                          className="text-[11px] text-red-800 hover:underline"
                        >
                          删除
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
              {refError && !sceneImageUrl && characterCards.length === 0 && (
                <p className="mt-2 text-xs text-red-800">{refError}</p>
              )}
            </section>

            <section
              ref={sceneSectionRef}
              tabIndex={0}
              className="border border-line bg-[#fffaf2] p-3 outline-none focus:border-accent"
              aria-label="场景参考图"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted">场景参考图</p>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => sceneInputRef.current?.click()}
                    className="border border-line px-2 py-1 text-[11px] text-accent hover:border-accent"
                  >
                    {sceneImageUrl ? '更换' : '上传 / 粘贴'}
                  </button>
                  {sceneImageUrl && (
                    <button
                      type="button"
                      onClick={() => setSceneImageUrl('')}
                      className="border border-line px-2 py-1 text-[11px] text-muted hover:text-ink"
                    >
                      清除
                    </button>
                  )}
                </div>
              </div>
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
              {sceneImageUrl ? (
                <div className="mt-2 border border-line bg-surface p-2">
                  <img src={sceneImageUrl} alt={sceneNote.trim() || '场景参考图'} className="aspect-video w-full object-cover" />
                  <input
                    value={sceneNote}
                    onChange={(event) => setSceneNote(event.target.value)}
                    placeholder="场景说明 / 备注，例如：白天公园休闲活动广场、前景石板凳、自然日光"
                    className="mt-2 w-full border border-line px-2 py-1 text-xs text-ink focus:border-accent focus:outline-none"
                    aria-label="场景说明 / 备注"
                  />
                </div>
              ) : (
                <>
                  <p className="mt-2 text-xs text-muted">点击上传，或聚焦此栏后 Ctrl/Cmd+V 粘贴。可填写场景说明，方便稳住空间布局与氛围。</p>
                  <input
                    value={sceneNote}
                    onChange={(event) => setSceneNote(event.target.value)}
                    placeholder="场景说明 / 备注，例如：白天公园休闲活动广场、前景石板凳、自然日光"
                    className="mt-2 w-full border border-line px-2 py-1 text-xs text-ink focus:border-accent focus:outline-none"
                    aria-label="场景说明 / 备注"
                  />
                </>
              )}
              {refError && <p className="mt-2 text-xs text-red-800">{refError}</p>}
            </section>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted">创意想法 / 故事梗概</p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    void requestCompleteSynopsis()
                  }}
                  className="border border-line px-2 py-1 text-[11px] text-accent hover:border-accent disabled:opacity-50"
                >
                  {completing ? '正在补全梗概…' : 'AI 结合参考图补全梗概'}
                </button>
              </div>
              {namedCards.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {namedCards.map((item, index) => {
                    const label = item.name.trim() || `角色 ${index + 1}`
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => insertCharacterName(label)}
                        className="border border-line bg-[#fff8ef] px-2 py-0.5 text-[11px] text-ink hover:border-accent"
                      >
                        {label}
                      </button>
                    )
                  })}
                </div>
              )}
              <textarea
                ref={conceptRef}
                required
                rows={5}
                value={concept}
                onChange={(event) => setConcept(event.target.value)}
                placeholder="例如：雨夜里女主在旧巷捡到一封未寄出的信，决定回到曾经离开的书店，把没说完的话讲完。"
                className="mt-1 w-full border border-line px-3 py-2 text-sm leading-relaxed text-ink focus:border-accent focus:outline-none"
              />
              {synopsisHint && <p className="mt-1 text-xs text-muted">{synopsisHint}</p>}
            </div>

            <label className="block text-xs text-muted">
              可选标题
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="不填则由 AI 推荐"
                className="mt-1 w-full border border-line px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </label>

            <fieldset>
              <legend className="text-xs text-muted">类型标签</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {TAGS.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    className={`px-3 py-1.5 text-xs transition ${
                      tags.includes(tag) ? 'bg-accent text-[#fff8ef]' : 'border border-line text-muted hover:text-ink'
                    }`}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </fieldset>

            <label className="block text-xs text-muted">
              视觉风格
              <input
                value={visualStyle}
                onChange={(event) => setVisualStyle(event.target.value)}
                list="style-presets"
                className="mt-1 w-full border border-line px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
              />
              <datalist id="style-presets">
                {STYLE_PRESETS.map((style) => (
                  <option key={style} value={style} />
                ))}
              </datalist>
            </label>

            <fieldset>
              <legend className="text-xs text-muted">期望分镜数量</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {SHOT_COUNT_PRESETS.map((count) => (
                  <button
                    key={count}
                    type="button"
                    onClick={() => {
                      setShotCount(count)
                      setShotCountInput(String(count))
                    }}
                    className={`px-3 py-1.5 text-xs transition ${
                      shotCount === count ? 'bg-accent text-[#fff8ef]' : 'border border-line text-muted hover:text-ink'
                    }`}
                  >
                    {count} 镜
                  </button>
                ))}
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={shotCountInput}
                  onChange={(event) => {
                    const raw = event.target.value
                    setShotCountInput(raw)
                    const next = Number(raw)
                    if (raw !== '' && Number.isFinite(next) && next >= 1) setShotCount(clampShotCount(next))
                  }}
                  onBlur={commitShotCountInput}
                  className="w-20 border border-line px-2 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
                  aria-label="自定义分镜数量"
                />
              </div>
            </fieldset>

            <fieldset>
              <legend className="text-xs text-muted">目标总时长</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {DURATION_PRESETS.map((duration) => (
                  <button
                    key={duration}
                    type="button"
                    onClick={() => {
                      setTargetDurationSec(duration)
                      setDurationInput(String(duration))
                    }}
                    className={`px-3 py-1.5 text-xs transition ${
                      targetDurationSec === duration
                        ? 'bg-accent text-[#fff8ef]'
                        : 'border border-line text-muted hover:text-ink'
                    }`}
                  >
                    {duration}s
                  </button>
                ))}
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={durationInput}
                  onChange={(event) => {
                    const raw = event.target.value
                    setDurationInput(raw)
                    const next = Number(raw)
                    if (raw !== '' && Number.isFinite(next) && next >= 1) setTargetDurationSec(Math.max(1, Math.round(next)))
                  }}
                  onBlur={commitDurationInput}
                  className="w-24 border border-line px-2 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
                  aria-label="自定义目标总时长"
                />
              </div>
            </fieldset>

            <label className="block text-xs text-muted">
              人物备注（可选）
              <input
                value={characterNotes}
                onChange={(event) => setCharacterNotes(event.target.value)}
                placeholder="例如：女主短发、米色风衣"
                className="mt-1 w-full border border-line px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </label>

            <label className="block text-xs text-muted">
              画风备注（可选）
              <input
                value={styleNotes}
                onChange={(event) => setStyleNotes(event.target.value)}
                placeholder="例如：水彩纸纹、低饱和暖光"
                className="mt-1 w-full border border-line px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={onClose}
                className="border border-line px-4 py-2 text-sm text-muted hover:text-ink disabled:opacity-50"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={busy}
                className="bg-accent px-4 py-2 text-sm font-medium text-[#fff8ef] hover:bg-accent-dim disabled:opacity-70"
              >
                {planning ? '正在规划分镜…' : '获取 AI 分镜建议'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleGenerate} className="mt-5 space-y-4">
            {plan && (
              <div className="border border-line bg-[#fffaf2] p-4">
                <p className="text-sm text-ink">推荐标题：{plan.title}</p>
                <p className="mt-1 text-xs text-muted">风格定位：{plan.visualStyle}</p>
                <p className="mt-1 text-xs text-muted">
                  推荐 {plan.shotCount} 镜 · 合计 {plan.targetDurationSec}s
                </p>
                <p className="mt-2 text-sm leading-relaxed text-ink">{plan.pacing}</p>
                {plan.shots.some((shot) => analyzeDialoguePacing(planShotDialogue(shot), shot.durationSec).isTight) && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border border-accent/40 bg-[#fff8ef] px-3 py-2">
                    <p className="text-xs text-accent">有镜头的台词超出当前时长，说完前就切画面的风险较高。</p>
                    <button
                      type="button"
                      data-testid="plan-align-all"
                      onClick={alignAllDurationsToDialogue}
                      className="border border-accent px-2 py-1 text-xs text-accent hover:bg-white"
                    >
                      全部按台词对齐时长
                    </button>
                  </div>
                )}
              </div>
            )}

            <label className="block text-xs text-muted">
              确认标题
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                className="mt-1 w-full border border-line px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </label>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs text-muted">
                分镜数量
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={shotCountInput}
                  onChange={(event) => {
                    const raw = event.target.value
                    setShotCountInput(raw)
                    const next = Number(raw)
                    if (raw !== '' && Number.isFinite(next) && next >= 1) applyShotCount(next)
                  }}
                  onBlur={commitShotCountInput}
                  className="mt-1 w-full border border-line px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                />
              </label>
              <label className="block text-xs text-muted">
                目标总时长（秒）
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={durationInput}
                  onChange={(event) => {
                    const raw = event.target.value
                    setDurationInput(raw)
                    const next = Number(raw)
                    if (raw !== '' && Number.isFinite(next) && next >= 1) applyDuration(next)
                  }}
                  onBlur={commitDurationInput}
                  className="mt-1 w-full border border-line px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                />
              </label>
            </div>

            <div className="space-y-3">
              {plan?.shots.map((shot, index) => (
                <article key={`${shot.index}-${index}`} className="border border-line bg-surface p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <p className="text-sm text-ink">
                      第 {index + 1} 镜 · {shot.stage}
                    </p>
                    <button
                      type="button"
                      disabled={(plan?.shots.length ?? 0) <= 1}
                      onClick={() => removePlanShot(index)}
                      className="border border-line px-2 py-1 text-[10px] text-muted hover:text-ink disabled:opacity-30"
                    >
                      删除本镜
                    </button>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <label className="block text-xs text-muted">
                      阶段定位
                      <input
                        value={shot.stage}
                        onChange={(event) => updatePlanShot(index, { stage: event.target.value })}
                        className="mt-1 w-full border border-line px-2 py-1.5 text-sm text-ink focus:border-accent focus:outline-none"
                      />
                    </label>
                    <label className="block text-xs text-muted">
                      时长（秒）
                      <input
                        type="number"
                        min={1}
                        data-testid={`plan-shot-duration-${index}`}
                        aria-label={`第 ${index + 1} 镜时长（秒）`}
                        value={planDurationInputs[index] ?? String(shot.durationSec)}
                        onChange={(event) => {
                          const raw = event.target.value
                          setPlanDurationInputs((current) => ({ ...current, [index]: raw }))
                          const next = Number(raw)
                          if (raw !== '' && Number.isFinite(next) && next >= 1) {
                            setPlanDuration(index, Math.max(1, Math.round(next)))
                          }
                        }}
                        onBlur={() => {
                          const durationSec = Math.max(1, Math.round(Number(planDurationInputs[index])) || shot.durationSec || 1)
                          setPlanDurationInputs((current) => ({ ...current, [index]: String(durationSec) }))
                          setPlanDuration(index, durationSec)
                        }}
                        className="mt-1 w-full border border-line px-2 py-1.5 text-sm text-ink focus:border-accent focus:outline-none"
                      />
                    </label>
                  </div>
                  <label className="mt-2 block text-xs text-muted">
                    核心画面与动作
                    <textarea
                      rows={2}
                      value={shot.visual}
                      onChange={(event) => updatePlanShot(index, { visual: event.target.value })}
                      className="mt-1 w-full border border-line px-2 py-1.5 text-sm text-ink focus:border-accent focus:outline-none"
                    />
                  </label>
                  <label className="mt-2 block text-xs text-muted">
                    台词
                    <textarea
                      rows={2}
                      data-testid={`plan-shot-dialogue-${index}`}
                      aria-label={`第 ${index + 1} 镜台词`}
                      value={planShotDialogue(shot)}
                      onChange={(event) => {
                        const dialogue = event.target.value
                        updatePlanShot(index, { dialogue, dialogueIntent: dialogue })
                      }}
                      className="mt-1 w-full border border-line px-2 py-1.5 text-sm text-ink focus:border-accent focus:outline-none"
                    />
                  </label>
                  {(() => {
                    const pacing = analyzeDialoguePacing(planShotDialogue(shot), shot.durationSec)
                    if (!pacing.isTight || !pacing.recommendedDurationSec) return null
                    return (
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border border-accent/40 bg-[#fff8ef] px-2 py-2" data-testid={`plan-pacing-warning-${index}`}>
                        <p className="text-xs text-accent">{formatDialoguePacingHint(pacing)}</p>
                        <button
                          type="button"
                          data-testid={`plan-stretch-${index}`}
                          onClick={() => {
                            const durationSec = pacing.recommendedDurationSec || shot.durationSec
                            setPlanDurationInputs((current) => ({ ...current, [index]: String(durationSec) }))
                            setPlanDuration(index, durationSec)
                          }}
                          className="border border-accent px-2 py-1 text-xs text-accent hover:bg-white"
                        >
                          拉长到 {pacing.recommendedDurationSec} 秒
                        </button>
                      </div>
                    )
                  })()}
                </article>
              ))}
            </div>

            <button
              type="button"
              disabled={(plan?.shots.length ?? 0) >= 12}
              onClick={() => applyShotCount((plan?.shots.length ?? shotCount) + 1)}
              className="w-full border border-dashed border-line py-2 text-xs text-muted hover:border-accent hover:text-accent disabled:opacity-40"
            >
              ＋ 增加一镜
            </button>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setStep(1)}
                className="border border-line px-4 py-2 text-sm text-muted hover:text-ink disabled:opacity-50"
              >
                返回修改想法
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  void requestPlan()
                }}
                className="border border-line px-4 py-2 text-sm text-ink hover:border-accent disabled:opacity-50"
              >
                {planning ? '正在重新规划…' : '重新给建议'}
              </button>
              <button
                type="submit"
                disabled={busy || !plan}
                className="bg-accent px-4 py-2 text-sm font-medium text-[#fff8ef] hover:bg-accent-dim disabled:opacity-70"
              >
                {generating ? '正在生成分镜…' : '按方案生成完整分镜并保存'}
              </button>
            </div>
          </form>
        )}

        {(planning || generating || completing) && (
          <p className="mt-4 animate-pulse text-center text-xs text-accent">
            {completing
              ? '正在结合人物与场景参考图补全故事梗概…'
              : planning
                ? '正在根据想法整理分镜节奏与逐镜大纲…'
                : '正在按确认方案生成完整分镜脚本…'}
          </p>
        )}
        {(planError || error) && (
          <p className="mt-4 text-center text-xs text-red-800" role="alert">
            {planError || error}
          </p>
        )}
      </div>
    </div>
  )
}
