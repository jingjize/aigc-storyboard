import { useEffect, useState, type FormEvent } from 'react'
import { resizeStoryboardPlan } from '../../shared/ai/planStoryboard'
import { planStoryboardWithFallback } from '../lib/aiClient'
import { listTemplates } from '../lib/templates'
import type { IdeaTag, NewIdeaForm, StoryboardPlan, StoryboardPlanShot, StyleTemplate } from '../types/storyboard'

const TAGS: IdeaTag[] = ['短视频', 'ACG', 'MV']
const STYLE_PRESETS = ['日系赛璐璐', '电影胶片', '3D 盲盒', '赛博朋克', '写实棚拍']
const SHOT_COUNT_PRESETS = [3, 4, 5, 6, 8, 10, 12]
const DURATION_PRESETS = [15, 30, 45, 60]

interface NewIdeaModalProps {
  open: boolean
  generating: boolean
  error?: string | null
  templates: StyleTemplate[]
  initialTemplateId?: string
  onClose: () => void
  onSubmit: (form: NewIdeaForm) => void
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
  const [characterNotes, setCharacterNotes] = useState('')
  const [styleNotes, setStyleNotes] = useState('')
  const [templateId, setTemplateId] = useState<string | undefined>(preset?.id)
  const [plan, setPlan] = useState<StoryboardPlan | null>(null)
  const [planning, setPlanning] = useState(false)
  const [planError, setPlanError] = useState<string | null>(null)
  const busy = generating || planning

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, busy, onClose])

  if (!open) return null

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

  const requestPlan = async () => {
    if (!concept.trim()) {
      setPlanError('请先写下创意想法或故事梗概。')
      return
    }
    setPlanning(true)
    setPlanError(null)
    try {
      const result = await planStoryboardWithFallback({
        title,
        tags,
        visualStyle,
        targetDurationSec,
        concept,
        shotCount,
        characterNotes,
        styleNotes,
      })
      const nextPlan = resizeStoryboardPlan(result.plan, shotCount, targetDurationSec)
      setPlan(nextPlan)
      setTitle((current) => current.trim() || nextPlan.title)
      setVisualStyle(nextPlan.visualStyle || visualStyle)
      setShotCount(nextPlan.shotCount)
      setTargetDurationSec(nextPlan.targetDurationSec)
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
    const count = Math.max(3, Math.min(12, Math.round(nextCount) || 5))
    setShotCount(count)
    setPlan((current) => (current ? resizeStoryboardPlan(current, count, targetDurationSec) : current))
  }

  const applyDuration = (nextDuration: number) => {
    const duration = Math.max(shotCount, Math.round(nextDuration) || 30)
    setTargetDurationSec(duration)
    setPlan((current) => (current ? resizeStoryboardPlan(current, shotCount, duration) : current))
  }

  const removePlanShot = (index: number) => {
    setPlan((current) => {
      if (!current || current.shots.length <= 3) return current
      const remaining = current.shots.filter((_, shotIndex) => shotIndex !== index)
      const next = resizeStoryboardPlan({ ...current, shots: remaining }, remaining.length, targetDurationSec)
      setShotCount(next.shotCount)
      return next
    })
  }

  const handleGenerate = (event: FormEvent) => {
    event.preventDefault()
    if (!plan) return
    onSubmit({
      title: title.trim() || plan.title,
      tags,
      visualStyle,
      targetDurationSec,
      templateId,
      concept,
      shotCount,
      characterNotes,
      styleNotes,
      plan: resizeStoryboardPlan(plan, shotCount, targetDurationSec),
    })
  }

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
            ? '先写下创意想法并选好镜数与时长，再请 AI 给出分镜规划。生成后不会自动全量生图。'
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

            <label className="block text-xs text-muted">
              创意想法 / 故事梗概
              <textarea
                required
                rows={5}
                value={concept}
                onChange={(event) => setConcept(event.target.value)}
                placeholder="例如：雨夜里女主在旧巷捡到一封未寄出的信，决定回到曾经离开的书店，把没说完的话讲完。"
                className="mt-1 w-full border border-line px-3 py-2 text-sm leading-relaxed text-ink focus:border-accent focus:outline-none"
              />
            </label>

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
                    onClick={() => setShotCount(count)}
                    className={`px-3 py-1.5 text-xs transition ${
                      shotCount === count ? 'bg-accent text-[#fff8ef]' : 'border border-line text-muted hover:text-ink'
                    }`}
                  >
                    {count} 镜
                  </button>
                ))}
                <input
                  type="number"
                  min={3}
                  max={12}
                  value={shotCount}
                  onChange={(event) => setShotCount(Math.max(3, Math.min(12, Number(event.target.value) || 5)))}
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
                    onClick={() => setTargetDurationSec(duration)}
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
                  min={15}
                  max={180}
                  value={targetDurationSec}
                  onChange={(event) => setTargetDurationSec(Number(event.target.value) || 30)}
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
                  min={3}
                  max={12}
                  value={shotCount}
                  onChange={(event) => applyShotCount(Number(event.target.value) || shotCount)}
                  className="mt-1 w-full border border-line px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                />
              </label>
              <label className="block text-xs text-muted">
                目标总时长（秒）
                <input
                  type="number"
                  min={15}
                  max={180}
                  value={targetDurationSec}
                  onChange={(event) => applyDuration(Number(event.target.value) || targetDurationSec)}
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
                      disabled={(plan?.shots.length ?? 0) <= 3}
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
                      建议时长（秒）
                      <input
                        type="number"
                        min={1}
                        value={shot.durationSec}
                        onChange={(event) =>
                          updatePlanShot(index, { durationSec: Math.max(1, Number(event.target.value) || 1) })
                        }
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
                    台词意图
                    <textarea
                      rows={2}
                      value={shot.dialogueIntent}
                      onChange={(event) => updatePlanShot(index, { dialogueIntent: event.target.value })}
                      className="mt-1 w-full border border-line px-2 py-1.5 text-sm text-ink focus:border-accent focus:outline-none"
                    />
                  </label>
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

        {(planning || generating) && (
          <p className="mt-4 animate-pulse text-center text-xs text-accent">
            {planning ? '正在根据想法整理分镜节奏与逐镜大纲…' : '正在按确认方案生成完整分镜脚本…'}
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
