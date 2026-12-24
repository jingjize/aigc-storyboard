import { useEffect, useMemo, useState } from 'react'
import type { Idea, StyleTemplate } from '../types/storyboard'
import { listTemplates } from '../lib/templates'

interface TemplateLibraryModalProps {
  open: boolean
  idea: Idea | null
  templates: StyleTemplate[]
  onClose: () => void
  onApply: (template: StyleTemplate, options: { syncTags: boolean; refreshShots: boolean }) => void
  onSaveCustom: (name: string, description: string) => void
  onCreateIdea: (template: StyleTemplate) => void
  onDeleteCustom: (templateId: string) => void
}

export function TemplateLibraryModal({
  open,
  idea,
  templates,
  onClose,
  onApply,
  onSaveCustom,
  onCreateIdea,
  onDeleteCustom,
}: TemplateLibraryModalProps) {
  const allTemplates = useMemo(() => listTemplates(templates), [templates])
  const [selectedId, setSelectedId] = useState(
    idea?.templateId && allTemplates.some((item) => item.id === idea.templateId)
      ? idea.templateId
      : (allTemplates[0]?.id ?? ''),
  )
  const [syncTags, setSyncTags] = useState(false)
  const [refreshShots, setRefreshShots] = useState(false)
  const [customName, setCustomName] = useState(idea ? `${idea.title} · 自定义` : '')
  const [customDescription, setCustomDescription] = useState(idea?.visualStyle ?? '')
  const [feedback, setFeedback] = useState<string | null>(null)

  const selected = allTemplates.find((item) => item.id === selectedId) ?? allTemplates[0] ?? null

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#241c14]/45 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="template-library-title"
        className="flex max-h-[92vh] w-full max-w-5xl flex-col border border-line bg-surface shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="border-b border-line px-6 py-4">
          <h2 id="template-library-title" className="text-xl text-ink">
            模板库 / 套用模板
          </h2>
          <p className="mt-1 text-sm text-muted">
            选择纸本风格卡片后，可套用到当前点子、存为自定义模板，或直接用该模板新建点子。
          </p>
        </div>

        <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto p-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(280px,0.8fr)]">
          <div className="grid gap-3 sm:grid-cols-2">
            {allTemplates.map((template) => {
              const active = template.id === selected?.id
              return (
                <button
                  key={template.id}
                  type="button"
                  onClick={() => setSelectedId(template.id)}
                  className={`border p-3 text-left transition ${
                    active ? 'border-accent bg-[#fff8ef]' : 'border-line bg-[#fffaf2] hover:border-accent/50'
                  }`}
                >
                  <div
                    className="mb-3 h-10 w-full"
                    style={{
                      background: `linear-gradient(90deg, ${template.previewTint.bg}, ${template.previewTint.bg2} 55%, ${template.previewTint.accent})`,
                    }}
                  />
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium text-ink">{template.name}</p>
                      <p className="text-[11px] text-muted">{template.subtitle}</p>
                    </div>
                    <span className="border border-line px-1.5 py-0.5 text-[10px] text-muted">
                      {template.isCustom ? '自定义' : '内置'}
                    </span>
                  </div>
                  <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-muted">{template.description}</p>
                  <p className="mt-2 text-[10px] text-muted">
                    建议 {template.defaultDurationSec}s · {template.recommendedShots.map((shot) => shot.scale).slice(0, 4).join(' / ')}
                  </p>
                </button>
              )
            })}
          </div>

          <div className="space-y-4">
            {selected && (
              <div className="border border-line bg-[#fffaf2] p-4">
                <p className="text-xs tracking-[0.14em] text-muted">当前选中</p>
                <h3 className="mt-1 text-lg text-ink">{selected.name}</h3>
                <p className="mt-1 text-xs text-muted">{selected.subtitle}</p>
                <p className="mt-3 text-sm leading-relaxed text-ink">{selected.description}</p>
                <p className="mt-3 text-xs text-muted">视觉风格 · {selected.visualStyle}</p>
                <p className="mt-1 text-xs text-muted">
                  推荐节奏 · {selected.recommendedShots.map((shot) => `${shot.scale}${shot.cameraMove}`).join('、')}
                </p>
                <div className="mt-3 flex flex-wrap gap-1">
                  {selected.defaultTags.map((tag) => (
                    <span key={tag} className="border border-line px-1.5 py-0.5 text-[10px] text-muted">
                      {tag}
                    </span>
                  ))}
                </div>

                <label className="mt-4 flex items-center gap-2 text-xs text-ink">
                  <input type="checkbox" checked={syncTags} onChange={(event) => setSyncTags(event.target.checked)} />
                  同步模板默认标签
                </label>
                <label className="mt-2 flex items-center gap-2 text-xs text-ink">
                  <input
                    type="checkbox"
                    checked={refreshShots}
                    onChange={(event) => setRefreshShots(event.target.checked)}
                  />
                  按模板推荐刷新景别 / 运镜
                </label>
                <p className="mt-2 text-[11px] leading-relaxed text-muted">
                  默认只做风格同步：保留画面描述、字幕、时长和已上传参考图，并替换 Prompt 中的模板关键词段。
                </p>

                <div className="mt-4 flex flex-col gap-2">
                  <button
                    type="button"
                    disabled={!idea}
                    onClick={() => {
                      onApply(selected, { syncTags, refreshShots })
                      setFeedback(`已套用「${selected.name}」到当前点子`)
                    }}
                    className="bg-accent px-3 py-2 text-sm text-[#fff8ef] hover:bg-accent-dim disabled:opacity-40"
                  >
                    套用到当前点子
                  </button>
                  <button
                    type="button"
                    onClick={() => onCreateIdea(selected)}
                    className="border border-line px-3 py-2 text-sm text-ink hover:border-accent"
                  >
                    用该模板新建点子
                  </button>
                  {selected.isCustom && (
                    <button
                      type="button"
                      onClick={() => onDeleteCustom(selected.id)}
                      className="border border-line px-3 py-2 text-sm text-red-800 hover:border-red-800/40"
                    >
                      删除自定义模板
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="border border-line bg-[#fffaf2] p-4">
              <h3 className="text-sm text-ink">将当前点子风格存为自定义模板</h3>
              <p className="mt-1 text-xs text-muted">填写名称和简介即可保存，内置模板不会被覆盖。</p>
              <label className="mt-3 block text-xs text-muted">
                模板名称
                <input
                  value={customName}
                  onChange={(event) => setCustomName(event.target.value)}
                  className="mt-1 w-full border border-line px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                />
              </label>
              <label className="mt-3 block text-xs text-muted">
                简介
                <textarea
                  rows={2}
                  value={customDescription}
                  onChange={(event) => setCustomDescription(event.target.value)}
                  className="mt-1 w-full border border-line px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                />
              </label>
              <button
                type="button"
                disabled={!idea || !customName.trim()}
                onClick={() => {
                  onSaveCustom(customName, customDescription)
                  setFeedback(`已保存自定义模板「${customName.trim()}」`)
                }}
                className="mt-3 w-full border border-line px-3 py-2 text-sm text-ink hover:border-accent disabled:opacity-40"
              >
                保存为自定义模板
              </button>
            </div>

            {feedback && (
              <p className="border border-accent/30 bg-[#fff8ef] px-3 py-2 text-sm text-accent" role="status">
                {feedback}
              </p>
            )}
          </div>
        </div>

        <div className="flex justify-end border-t border-line px-6 py-3">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm text-muted hover:text-ink">
            关闭
          </button>
        </div>
      </div>
    </div>
  )
}
