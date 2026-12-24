import { useEffect, useState, type FormEvent } from 'react'
import type { IdeaTag, NewIdeaForm, StyleTemplate } from '../types/storyboard'
import { listTemplates } from '../lib/templates'

const TAGS: IdeaTag[] = ['短视频', 'ACG', 'MV']
const STYLE_PRESETS = ['日系赛璐璐', '电影胶片', '3D 盲盒', '赛博朋克', '写实棚拍']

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
  const [title, setTitle] = useState('')
  const [tags, setTags] = useState<IdeaTag[]>(preset ? [...preset.defaultTags] : ['短视频'])
  const [visualStyle, setVisualStyle] = useState(preset?.visualStyle ?? '日系赛璐璐')
  const [targetDurationSec, setTargetDurationSec] = useState(preset?.defaultDurationSec ?? 45)
  const [templateId, setTemplateId] = useState<string | undefined>(preset?.id)

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !generating) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, generating, onClose])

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

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    onSubmit({ title, tags, visualStyle, targetDurationSec, templateId })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#241c14]/45 p-4"
      onClick={() => {
        if (!generating) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-idea-title"
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto border border-line bg-surface p-6 shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="new-idea-title" className="text-xl text-ink">
          新建点子
        </h2>
        <p className="mt-1 text-sm text-muted">
          可先套用风格模板，再生成分镜脚本。已配置 LLM 时走真实模型，否则本地模拟。生成后不会自动全量生图。
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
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
            点子标题
            <input
              required
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="例如：雨夜角色短片"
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
                    tags.includes(tag)
                      ? 'bg-accent text-[#fff8ef]'
                      : 'border border-line text-muted hover:text-ink'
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

          <label className="block text-xs text-muted">
            目标时长（秒）
            <input
              type="number"
              min={15}
              max={180}
              value={targetDurationSec}
              onChange={(event) => setTargetDurationSec(Number(event.target.value) || 30)}
              className="mt-1 w-full border border-line px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
            />
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={generating}
              onClick={onClose}
              className="border border-line px-4 py-2 text-sm text-muted hover:text-ink disabled:opacity-50"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={generating}
              className="bg-accent px-4 py-2 text-sm font-medium text-[#fff8ef] hover:bg-accent-dim disabled:opacity-70"
            >
              {generating ? '正在生成分镜…' : '生成分镜脚本'}
            </button>
          </div>
        </form>

        {generating && (
          <p className="mt-4 animate-pulse text-center text-xs text-accent">
            正在拆解镜头结构、分配时长与 Prompt 模板…
          </p>
        )}
        {error && (
          <p className="mt-4 text-center text-xs text-red-800" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  )
}
